from fastapi import APIRouter, HTTPException, status

from kinetype.database import DbSessionDep
from kinetype.modules.challenge.schemas import AttemptResult
from kinetype.modules.profile import service
from kinetype.modules.profile.schemas import AttemptSummary, ProfileSummary
from kinetype.web_session import VerifiedUserIdDep

router = APIRouter(prefix="/api", tags=["profile"])


@router.get("/me")
def read_me(user_id: VerifiedUserIdDep, db: DbSessionDep) -> ProfileSummary:
    return service.profile_summary(db, user_id)


@router.get("/attempts")
def read_attempts(user_id: VerifiedUserIdDep, db: DbSessionDep) -> list[AttemptSummary]:
    return service.attempt_summaries(db, user_id)


@router.get("/attempts/{attempt_id}")
def read_attempt(attempt_id: int, user_id: VerifiedUserIdDep, db: DbSessionDep) -> AttemptResult:
    result = service.attempt_result(db, user_id, attempt_id)
    if result is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found")

    return result
