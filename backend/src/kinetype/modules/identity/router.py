from fastapi import APIRouter, HTTPException, Request, status

from kinetype.database import DbSessionDep
from kinetype.modules.identity import service
from kinetype.modules.identity.schemas import Credentials, LoginResult, SessionView
from kinetype.web_session import (
    USER_ID_KEY,
    SessionStage,
    clear_session,
    current_stage,
    start_password_session,
)

router = APIRouter(prefix="/api", tags=["identity"])


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(credentials: Credentials, request: Request, db: DbSessionDep) -> LoginResult:
    try:
        user = service.register_user(db, credentials.username, credentials.password)
    except service.UsernameTakenError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Username is taken"
        ) from error

    start_password_session(request, user.id)
    return LoginResult(username=user.username, next="enroll")


@router.post("/login")
def login(credentials: Credentials, request: Request, db: DbSessionDep) -> LoginResult:
    user = service.authenticate(db, credentials.username, credentials.password)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Wrong username or password"
        )

    start_password_session(request, user.id)
    return LoginResult(
        username=user.username, next="challenge" if service.is_enrolled(user) else "enroll"
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request) -> None:
    clear_session(request)


@router.get("/session")
def read_session(request: Request, db: DbSessionDep) -> SessionView:
    stage = current_stage(request)
    user = (
        None
        if stage == SessionStage.ANONYMOUS
        else service.find_user(db, request.session[USER_ID_KEY])
    )
    if user is None:
        clear_session(request)
        return SessionView(stage=SessionStage.ANONYMOUS, username=None, enrolled=False)

    return SessionView(stage=stage, username=user.username, enrolled=service.is_enrolled(user))
