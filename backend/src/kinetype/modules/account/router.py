import math

from fastapi import APIRouter, HTTPException, Request, status
from sqlmodel import Session

from kinetype.database import DbSessionDep
from kinetype.modules.account import service
from kinetype.modules.account.schemas import AccountDeletion, PasswordChange
from kinetype.modules.check_limits import service as check_limits_service
from kinetype.modules.identity import service as identity_service
from kinetype.web_session import (
    PasswordUserIdDep,
    VerifiedUserIdDep,
    clear_session,
    start_verified_session,
)

router = APIRouter(prefix="/api/account", tags=["account"])


def confirm_password(db: Session, user_id: int, password: str) -> None:
    try:
        check_limits_service.start_try(db, user_id)
    except check_limits_service.ChecksPausedError as error:
        minutes = math.ceil(check_limits_service.try_state(db, user_id).wait_seconds / 60)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many tries. Try again in {minutes} min.",
        ) from error

    if not identity_service.confirm_password(db, user_id, password):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Wrong password")


@router.post("/delete", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    body: AccountDeletion, request: Request, user_id: PasswordUserIdDep, db: DbSessionDep
) -> None:
    confirm_password(db, user_id, body.password)
    service.delete_account(db, user_id)
    clear_session(request)


@router.post("/password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(
    body: PasswordChange, request: Request, user_id: VerifiedUserIdDep, db: DbSessionDep
) -> None:
    confirm_password(db, user_id, body.current_password)
    user = identity_service.change_password(db, user_id, body.new_password)
    check_limits_service.clear(db, user_id)
    start_verified_session(request, user)
