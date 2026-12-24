from fastapi import APIRouter, Depends, HTTPException, Request, status

from kinetype.database import DbSessionDep
from kinetype.modules.enrollment import service
from kinetype.modules.enrollment.schemas import EnrollmentProgress, EnrollmentStep, TypingSubmission
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.events import InvalidEventsError
from kinetype.web_errors import require_consent
from kinetype.web_session import (
    PasswordUserIdDep,
    VerifiedUserIdDep,
    mark_verified,
    start_password_session,
)

router = APIRouter(prefix="/api/enroll", tags=["enrollment"])


@router.get("/next")
def read_next_step(user_id: PasswordUserIdDep, db: DbSessionDep) -> EnrollmentStep:
    return service.next_step(db, user_id)


@router.post("", dependencies=[Depends(require_consent)])
def submit_sample(
    submission: TypingSubmission, request: Request, user_id: PasswordUserIdDep, db: DbSessionDep
) -> EnrollmentProgress:
    try:
        progress = service.submit_sample(db, user_id, submission)
    except service.EnrollmentClosedError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Enrollment is complete"
        ) from error
    except service.UnusableSentenceError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Sentence is not available"
        ) from error
    except InvalidEventsError as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=error.reason
        ) from error
    except service.TooManyTyposError as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Too many typos"
        ) from error

    if progress.profile_ready:
        mark_verified(request)

    return progress


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
def reset_enrollment(request: Request, user_id: VerifiedUserIdDep, db: DbSessionDep) -> None:
    service.reset_enrollment(db, user_id, delete_history=request.app.state.public)
    start_password_session(request, identity_service.get_user(db, user_id))
