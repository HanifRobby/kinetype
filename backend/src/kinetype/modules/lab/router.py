from fastapi import APIRouter

from kinetype.database import DbSessionDep
from kinetype.modules.lab import service
from kinetype.modules.lab.schemas import PARAMETER_BOUNDS, LabDefaults, LabParameters, LabReplay
from kinetype.web_session import VerifiedUserIdDep

router = APIRouter(prefix="/api/lab", tags=["lab"])


@router.get("/defaults")
def read_defaults(user_id: VerifiedUserIdDep) -> LabDefaults:
    return LabDefaults(parameters=LabParameters(), bounds=PARAMETER_BOUNDS)


@router.post("/replay")
def replay(parameters: LabParameters, user_id: VerifiedUserIdDep, db: DbSessionDep) -> LabReplay:
    return service.replay(db, user_id, parameters)
