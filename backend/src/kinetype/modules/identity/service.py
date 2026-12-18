from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from kinetype.modules.identity.models import User

password_hasher = PasswordHasher()


class UsernameTakenError(Exception):
    pass


def register_user(db: Session, username: str, password: str) -> User:
    user = User(username=username, password_hash=password_hasher.hash(password))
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
    if user is None:
        return None

    try:
        password_hasher.verify(user.password_hash, password)
    except VerificationError:
        return None

    if password_hasher.check_needs_rehash(user.password_hash):
        user.password_hash = password_hasher.hash(password)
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


def delete_user(db: Session, user_id: int) -> None:
    db.delete(get_user(db, user_id))
    db.commit()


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


def add_learning_column(db: Session) -> None:
    columns = inspect(db.connection()).get_columns(User.__tablename__)
    if "learn_from_verified" in {column["name"] for column in columns}:
        return

    db.connection().execute(
        text("ALTER TABLE users ADD COLUMN learn_from_verified BOOLEAN NOT NULL DEFAULT 0")
    )
    db.commit()
