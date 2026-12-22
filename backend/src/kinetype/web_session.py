from collections.abc import Iterator
from enum import StrEnum
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.exc import SQLAlchemyError
from sqlmodel import Session

from kinetype.database import DbSessionDep
from kinetype.modules.identity import service as identity_service
from kinetype.modules.identity.models import User

STAGE_KEY = "stage"
USER_ID_KEY = "user_id"
SESSION_VERSION_KEY = "session_version"
USER_CREATED_KEY = "user_created_at"
CHALLENGE_SENTENCE_KEY = "challenge_sentence_id"
SOMEONE_ELSE_SENTENCE_KEY = "someone_else_sentence_id"


class SessionStage(StrEnum):
    ANONYMOUS = "anonymous"
    PASSWORD_OK = "password_ok"
    VERIFIED = "verified"


def current_stage(request: Request) -> SessionStage:
    return SessionStage(request.session.get(STAGE_KEY, SessionStage.ANONYMOUS))


def start_password_session(request: Request, user: User) -> None:
    request.session.clear()
    request.session[STAGE_KEY] = SessionStage.PASSWORD_OK.value
    request.session[USER_ID_KEY] = user.id
    request.session[SESSION_VERSION_KEY] = user.session_version
    request.session[USER_CREATED_KEY] = user.created_at.isoformat()


def session_user_id(request: Request) -> int | None:
    return request.session.get(USER_ID_KEY)


def mark_verified(request: Request) -> None:
    request.session[STAGE_KEY] = SessionStage.VERIFIED.value


def start_verified_session(request: Request, user: User) -> None:
    start_password_session(request, user)
    mark_verified(request)


def clear_session(request: Request) -> None:
    request.session.clear()


def belongs_to(request: Request, user: User) -> bool:
    return (
        request.session.get(SESSION_VERSION_KEY) == user.session_version
        and request.session.get(USER_CREATED_KEY) == user.created_at.isoformat()
    )


def current_user(request: Request, db: Session) -> User | None:
    user_id = session_user_id(request)
    user = None if user_id is None else identity_service.find_user(db, user_id)
    if user is None or not belongs_to(request, user):
        clear_session(request)
        return None

    return user


def sign_out(request: Request, db: Session) -> None:
    user = current_user(request, db)
    if user is not None and current_stage(request) == SessionStage.VERIFIED:
        identity_service.next_session_version(db, user.id)

    clear_session(request)


def remember_challenge_sentence(
    request: Request, sentence_id: int, key: str = CHALLENGE_SENTENCE_KEY
) -> None:
    request.session[key] = sentence_id


def forget_challenge_sentence(request: Request, key: str = CHALLENGE_SENTENCE_KEY) -> None:
    request.session.pop(key, None)


def issued_challenge_sentence(request: Request, key: str = CHALLENGE_SENTENCE_KEY) -> int | None:
    return request.session.get(key)


def not_authenticated() -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")


def user_in_stages(
    request: Request, db: Session, allowed_stages: set[SessionStage]
) -> Iterator[int]:
    if current_stage(request) not in allowed_stages or current_user(request, db) is None:
        raise not_authenticated()

    identity_service.expect_session_version(db, request.session[SESSION_VERSION_KEY])
    try:
        yield request.session[USER_ID_KEY]
    except (SQLAlchemyError, identity_service.SessionEndedError) as error:
        db.rollback()
        if current_user(request, db) is None:
            raise not_authenticated() from error

        raise


def get_password_user_id(request: Request, db: DbSessionDep) -> Iterator[int]:
    yield from user_in_stages(request, db, {SessionStage.PASSWORD_OK, SessionStage.VERIFIED})


def get_verified_user_id(request: Request, db: DbSessionDep) -> Iterator[int]:
    yield from user_in_stages(request, db, {SessionStage.VERIFIED})


PasswordUserIdDep = Annotated[int, Depends(get_password_user_id)]
VerifiedUserIdDep = Annotated[int, Depends(get_verified_user_id)]
