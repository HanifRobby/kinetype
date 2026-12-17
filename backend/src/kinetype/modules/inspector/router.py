from fastapi import APIRouter, HTTPException, status

from kinetype.database import DbSessionDep
from kinetype.modules.inspector import service
from kinetype.modules.inspector.schemas import Inspection, SampleSummary
from kinetype.web_session import VerifiedUserIdDep

router = APIRouter(prefix="/api/inspect", tags=["inspector"])


def found(inspection: Inspection | None) -> Inspection:
    if inspection is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Keystrokes not found")

    return inspection


@router.get("/samples")
def read_samples(user_id: VerifiedUserIdDep, db: DbSessionDep) -> list[SampleSummary]:
    return service.sample_summaries(db, user_id)


@router.get("/samples/{sample_id}")
def read_sample(sample_id: int, user_id: VerifiedUserIdDep, db: DbSessionDep) -> Inspection:
    return found(service.inspect_sample(db, user_id, sample_id))


@router.get("/attempts/{attempt_id}")
def read_attempt(attempt_id: int, user_id: VerifiedUserIdDep, db: DbSessionDep) -> Inspection:
    return found(service.inspect_attempt(db, user_id, attempt_id))
