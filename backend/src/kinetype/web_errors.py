import math
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import timedelta

from fastapi import HTTPException, Request, status

from kinetype.database import DbSessionDep
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.check_limits import service as check_limits_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.events import InvalidEventsError
from kinetype.modules.sentences import service as sentences_service
from kinetype.web_session import PasswordUserIdDep


def wait_text(wait: timedelta) -> str:
    hours, minutes = divmod(math.ceil(wait.total_seconds() / 60), 60)
    return f"{hours} h {minutes} min" if hours else f"{minutes} min"


def require_consent(request: Request, user_id: PasswordUserIdDep, db: DbSessionDep) -> None:
    if not request.app.state.public:
        return

    if not identity_service.has_current_consent(identity_service.get_user(db, user_id)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Agree to the stored data first"
        )


def require_daily_checks_left(
    request: Request, user_id: PasswordUserIdDep, db: DbSessionDep
) -> None:
    if not request.app.state.public:
        return

    try:
        challenge_service.refuse_over_daily_checks(db, user_id)
    except challenge_service.DailyChecksError as error:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"This account saved {challenge_service.DAILY_CHECKS} checks in 24 hours. "
            f"Try again in {wait_text(error.wait)}.",
        ) from error


@contextmanager
def typing_check_errors() -> Iterator[None]:
    try:
        yield
    except challenge_service.NotEnrolledError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Enrollment is not done"
        ) from error
    except sentences_service.SentenceNotIssuedError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Sentence was not issued"
        ) from error
    except sentences_service.SentenceExpiredError as error:
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="The sentence expired. Type this new one.",
        ) from error
    except check_limits_service.ChecksPausedError as error:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Checks are paused for this account. Try again later.",
        ) from error
    except InvalidEventsError as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=error.reason
        ) from error
