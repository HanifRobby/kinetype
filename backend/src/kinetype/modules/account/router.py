import math

from fastapi import APIRouter, HTTPException, Request, status

from kinetype.database import DbSessionDep
from kinetype.modules.account import service
from kinetype.modules.account.schemas import AccountDeletion
from kinetype.modules.check_limits import service as check_limits_service
from kinetype.modules.identity import service as identity_service
from kinetype.web_errors import deleted_account_errors
from kinetype.web_session import PasswordUserIdDep, clear_session

router = APIRouter(prefix="/api/account", tags=["account"])


@router.post("/delete", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    body: AccountDeletion, request: Request, user_id: PasswordUserIdDep, db: DbSessionDep
) -> None:
    with deleted_account_errors():
        try:
            check_limits_service.start_try(db, user_id)
        except check_limits_service.ChecksPausedError as error:
            minutes = math.ceil(check_limits_service.try_state(db, user_id).wait_seconds / 60)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many tries. Try again in {minutes} min.",
            ) from error

        user = identity_service.get_user(db, user_id)
        if not identity_service.password_matches(user.password_hash, body.password):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Wrong password")

        service.delete_account(db, user_id)

    clear_session(request)
