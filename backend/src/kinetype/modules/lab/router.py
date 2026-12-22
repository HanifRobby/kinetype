from fastapi import APIRouter

from kinetype.database import DbSessionDep
from kinetype.heavy_jobs import heavy_job_busy, heavy_job_slot
from kinetype.modules.lab import service
from kinetype.modules.lab.schemas import LabDefaults, LabParameters, LabReplay
from kinetype.web_session import VerifiedUserIdDep

router = APIRouter(prefix="/api/lab", tags=["lab"])


@router.get("/defaults")
def read_defaults(user_id: VerifiedUserIdDep) -> LabDefaults:
    return service.defaults()


@router.post("/replay")
def replay(parameters: LabParameters, user_id: VerifiedUserIdDep, db: DbSessionDep) -> LabReplay:
    if not heavy_job_slot.acquire(blocking=False):
        raise heavy_job_busy()

    try:
        return service.replay(db, user_id, parameters)
    finally:
        heavy_job_slot.release()
