from threading import BoundedSemaphore

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select, update

from kinetype.database import utc_now
from kinetype.modules.identity.consent import CONSENT_VERSION
from kinetype.modules.identity.models import User

password_hasher = PasswordHasher()
PASSWORD_HASH_SLOTS = 2
password_hash_slots = BoundedSemaphore(PASSWORD_HASH_SLOTS)
SESSION_VERSION_KEY = "session_version"


class UsernameTakenError(Exception):
    pass


class SessionEndedError(Exception):
    pass


class OutdatedConsentError(Exception):
    pass


def hash_password(password: str) -> str:
    with password_hash_slots:
        return password_hasher.hash(password)


def password_matches(password_hash: str, password: str) -> bool:
    with password_hash_slots:
        try:
            return password_hasher.verify(password_hash, password)
        except VerificationError:
            return False


UNKNOWN_USER_HASH = hash_password("unknown-user-placeholder")


def require_current_text(consent_version: str | None) -> None:
    if consent_version != CONSENT_VERSION:
        raise OutdatedConsentError


def has_current_consent(user: User) -> bool:
    return user.consent_version == CONSENT_VERSION


def mark_consent(user: User) -> None:
    user.consented_at = utc_now()
    user.consent_version = CONSENT_VERSION


def record_consent(db: Session, user_id: int, consent_version: str) -> None:
    require_current_text(consent_version)
    user = lock_user(db, user_id)
    if not has_current_consent(user):
        mark_consent(user)
        db.add(user)
        db.commit()


def register_user(db: Session, username: str, password: str, agreed: bool = False) -> User:
    user = User(username=username, password_hash=hash_password(password))
    if agreed:
        mark_consent(user)

    db.add(user)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise UsernameTakenError(username) from error

    db.refresh(user)
    return user


def authenticate(db: Session, username: str, password: str) -> User | None:
    user = find_user_by_username(db, username)
    db.close()
    password_hash = UNKNOWN_USER_HASH if user is None else user.password_hash
    if not password_matches(password_hash, password) or user is None:
        return None

    if password_hasher.check_needs_rehash(user.password_hash):
        user.password_hash = hash_password(password)
        db.add(user)
        db.commit()
        db.refresh(user)

    return user


def find_user_by_username(db: Session, username: str) -> User | None:
    return db.exec(select(User).where(User.username == username)).first()


def get_user(db: Session, user_id: int) -> User:
    return db.get_one(User, user_id)


def list_users(db: Session) -> list[User]:
    return list(db.exec(select(User).order_by(col(User.id))).all())


def find_user(db: Session, user_id: int) -> User | None:
    return db.get(User, user_id)


def confirm_password(db: Session, user_id: int, password: str) -> bool:
    password_hash = get_user(db, user_id).password_hash
    db.close()
    return password_matches(password_hash, password)


def change_password(db: Session, user_id: int, new_password: str) -> User:
    db.close()
    password_hash = hash_password(new_password)
    user = lock_user(db, user_id)
    user.password_hash = password_hash
    user.session_version += 1
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def expect_session_version(db: Session, session_version: int) -> None:
    db.info[SESSION_VERSION_KEY] = session_version


def lock_user(db: Session, user_id: int) -> User:
    user = db.get_one(User, user_id, with_for_update=True, populate_existing=True)
    if db.info.get(SESSION_VERSION_KEY, user.session_version) != user.session_version:
        raise SessionEndedError

    return user


def delete_user(db: Session, user_id: int) -> None:
    db.delete(get_user(db, user_id))
    db.commit()


def next_session_version(db: Session, user_id: int) -> None:
    db.exec(
        update(User).where(col(User.id) == user_id).values(session_version=User.session_version + 1)
    )
    db.commit()


def clear_enrollment(db: Session, user_id: int) -> None:
    get_user(db, user_id).threshold = None
    next_session_version(db, user_id)


def set_threshold(db: Session, user_id: int, threshold: float) -> None:
    user = lock_user(db, user_id)
    user.threshold = threshold
    db.add(user)
    db.commit()


def is_enrolled(user: User) -> bool:
    return user.threshold is not None


def is_learning_enabled(db: Session, user_id: int) -> bool:
    return get_user(db, user_id).learn_from_verified


def set_learning_enabled(db: Session, user_id: int, enabled: bool) -> bool:
    user = lock_user(db, user_id)
    user.learn_from_verified = enabled
    db.add(user)
    db.commit()
    db.refresh(user)
    return user.learn_from_verified
