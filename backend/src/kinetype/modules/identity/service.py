from threading import BoundedSemaphore

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from kinetype.modules.identity.models import User

password_hasher = PasswordHasher()
PASSWORD_HASH_SLOTS = 2
password_hash_slots = BoundedSemaphore(PASSWORD_HASH_SLOTS)


class UsernameTakenError(Exception):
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


def register_user(db: Session, username: str, password: str) -> User:
    user = User(username=username, password_hash=hash_password(password))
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


def find_user(db: Session, user_id: int) -> User | None:
    return db.get(User, user_id)


def lock_user(db: Session, user_id: int) -> None:
    db.get_one(User, user_id, with_for_update=True)


def delete_user(db: Session, user_id: int) -> None:
    db.delete(get_user(db, user_id))
    db.commit()


def next_session_version(db: Session, user_id: int) -> User:
    user = get_user(db, user_id)
    user.session_version = User.session_version + 1
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def set_threshold(db: Session, user_id: int, threshold: float | None) -> None:
    user = get_user(db, user_id)
    user.threshold = threshold
    db.add(user)
    db.commit()


def is_enrolled(user: User) -> bool:
    return user.threshold is not None


def is_learning_enabled(db: Session, user_id: int) -> bool:
    return get_user(db, user_id).learn_from_verified


def set_learning_enabled(db: Session, user_id: int, enabled: bool) -> bool:
    user = get_user(db, user_id)
    user.learn_from_verified = enabled
    db.add(user)
    db.commit()
    db.refresh(user)
    return user.learn_from_verified
