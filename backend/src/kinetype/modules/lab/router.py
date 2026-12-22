from threading import Lock

from fastapi import APIRouter, HTTPException, status

from kinetype.database import DbSessionDep
from kinetype.modules.lab import service
from kinetype.modules.lab.schemas import LabDefaults, LabParameters, LabReplay
from kinetype.web_session import VerifiedUserIdDep

router = APIRouter(prefix="/api/lab", tags=["lab"])
replay_slot = Lock()


@router.get("/defaults")
def read_defaults(user_id: VerifiedUserIdDep) -> LabDefaults:
    return service.defaults()


@router.post("/replay")
def replay(parameters: LabParameters, user_id: VerifiedUserIdDep, db: DbSessionDep) -> LabReplay:
    if not replay_slot.acquire(blocking=False):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Another replay is running. Try again soon.",
        )

    try:
        return service.replay(db, user_id, parameters)
    finally:
        replay_slot.release()
