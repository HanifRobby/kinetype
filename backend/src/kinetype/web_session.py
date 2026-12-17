from enum import StrEnum
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status

STAGE_KEY = "stage"
USER_ID_KEY = "user_id"
CHALLENGE_SENTENCE_KEY = "challenge_sentence_id"
SOMEONE_ELSE_SENTENCE_KEY = "someone_else_sentence_id"
FAILED_ATTEMPTS_KEY = "failed_attempts"


class SessionStage(StrEnum):
    ANONYMOUS = "anonymous"
    PASSWORD_OK = "password_ok"
    VERIFIED = "verified"


def current_stage(request: Request) -> SessionStage:
    return SessionStage(request.session.get(STAGE_KEY, SessionStage.ANONYMOUS))


def start_password_session(request: Request, user_id: int) -> None:
    request.session.clear()
    request.session[STAGE_KEY] = SessionStage.PASSWORD_OK.value
    request.session[USER_ID_KEY] = user_id


def session_user_id(request: Request) -> int | None:
    return request.session.get(USER_ID_KEY)


def mark_verified(request: Request) -> None:
    request.session[STAGE_KEY] = SessionStage.VERIFIED.value
    request.session.pop(FAILED_ATTEMPTS_KEY, None)


def clear_session(request: Request) -> None:
    request.session.clear()


def remember_challenge_sentence(
    request: Request, sentence_id: int, key: str = CHALLENGE_SENTENCE_KEY
) -> None:
    request.session[key] = sentence_id


def forget_challenge_sentence(request: Request, key: str = CHALLENGE_SENTENCE_KEY) -> None:
    request.session.pop(key, None)


def issued_challenge_sentence(request: Request, key: str = CHALLENGE_SENTENCE_KEY) -> int | None:
    return request.session.get(key)


def failed_attempts(request: Request) -> int:
    return request.session.get(FAILED_ATTEMPTS_KEY, 0)


def record_failed_attempt(request: Request) -> int:
    count = failed_attempts(request) + 1
    request.session[FAILED_ATTEMPTS_KEY] = count
    return count


def require_user_in_stages(request: Request, allowed_stages: set[SessionStage]) -> int:
    if current_stage(request) not in allowed_stages:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")

    return request.session[USER_ID_KEY]


def get_password_user_id(request: Request) -> int:
    return require_user_in_stages(request, {SessionStage.PASSWORD_OK, SessionStage.VERIFIED})


def get_verified_user_id(request: Request) -> int:
    return require_user_in_stages(request, {SessionStage.VERIFIED})


PasswordUserIdDep = Annotated[int, Depends(get_password_user_id)]
VerifiedUserIdDep = Annotated[int, Depends(get_verified_user_id)]
