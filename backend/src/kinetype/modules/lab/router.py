from fastapi import APIRouter

from kinetype.database import DbSessionDep
from kinetype.heavy_jobs import heavy_job
from kinetype.modules.lab import service
from kinetype.modules.lab.schemas import LabDefaults, LabParameters, LabReplay
from kinetype.web_session import VerifiedUserIdDep

router = APIRouter(prefix="/api/lab", tags=["lab"])


@router.get("/defaults")
def read_defaults(user_id: VerifiedUserIdDep) -> LabDefaults:
    return service.defaults()


@router.post("/replay")
def replay(parameters: LabParameters, user_id: VerifiedUserIdDep, db: DbSessionDep) -> LabReplay:
    with heavy_job():
        return service.replay(db, user_id, parameters)
