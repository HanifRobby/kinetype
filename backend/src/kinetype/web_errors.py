from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import HTTPException, status
from sqlalchemy.exc import NoResultFound

from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.check_limits import service as check_limits_service
from kinetype.modules.keystrokes.events import InvalidEventsError
from kinetype.web_session import not_authenticated


@contextmanager
def deleted_account_errors() -> Iterator[None]:
    try:
        yield
    except NoResultFound as error:
        raise not_authenticated() from error


@contextmanager
def typing_check_errors() -> Iterator[None]:
    try:
        with deleted_account_errors():
            yield
    except challenge_service.NotEnrolledError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Enrollment is not done"
        ) from error
    except challenge_service.SentenceNotIssuedError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Sentence was not issued"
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
