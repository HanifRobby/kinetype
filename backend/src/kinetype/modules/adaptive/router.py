from fastapi import APIRouter

from kinetype.database import DbSessionDep
from kinetype.modules.adaptive import service
from kinetype.modules.adaptive.schemas import AdaptiveProfileState, AdaptiveSettingUpdate
from kinetype.web_session import VerifiedUserIdDep

router = APIRouter(prefix="/api/adaptive", tags=["adaptive"])


@router.get("")
def read_adaptive_state(user_id: VerifiedUserIdDep, db: DbSessionDep) -> AdaptiveProfileState:
    return service.profile_state(db, user_id)


@router.patch("/setting")
def update_learning_setting(
    body: AdaptiveSettingUpdate, user_id: VerifiedUserIdDep, db: DbSessionDep
) -> AdaptiveProfileState:
    return service.set_learning_enabled(db, user_id, body.learn_from_verified)


@router.post("/reset")
def reset_to_enrollment(user_id: VerifiedUserIdDep, db: DbSessionDep) -> AdaptiveProfileState:
    return service.reset_to_enrollment(db, user_id)
