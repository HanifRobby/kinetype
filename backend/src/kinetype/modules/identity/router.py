from hmac import compare_digest

from fastapi import APIRouter, HTTPException, Request, status

from kinetype.database import DbSessionDep
from kinetype.modules.identity import service
from kinetype.modules.identity.schemas import (
    ConsentAgreement,
    Credentials,
    LoginResult,
    RegistrationCredentials,
    SessionView,
)
from kinetype.web_session import (
    PasswordUserIdDep,
    SessionStage,
    current_stage,
    current_user,
    sign_out,
    start_password_session,
)

router = APIRouter(prefix="/api", tags=["identity"])


def outdated_consent() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Reload the page, read the new text about your data, then agree.",
    )


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(
    credentials: RegistrationCredentials, request: Request, db: DbSessionDep
) -> LoginResult:
    invite_code = request.app.state.invite_code
    if invite_code and (
        credentials.invite_code is None
        or not compare_digest(credentials.invite_code.encode(), invite_code.encode())
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="A valid invite code is required",
        )

    public = request.app.state.public
    if public:
        try:
            service.require_current_text(credentials.consent_version)
        except service.OutdatedConsentError as error:
            raise outdated_consent() from error

    try:
        user = service.register_user(db, credentials.username, credentials.password, agreed=public)
    except service.UsernameTakenError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Username is taken"
        ) from error

    start_password_session(request, user)
    return LoginResult(username=user.username, next="enroll")


@router.post("/login")
def login(credentials: Credentials, request: Request, db: DbSessionDep) -> LoginResult:
    user = service.authenticate(db, credentials.username, credentials.password)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Wrong username or password"
        )

    start_password_session(request, user)
    return LoginResult(
        username=user.username, next="challenge" if service.is_enrolled(user) else "enroll"
    )


@router.post("/consent", status_code=status.HTTP_204_NO_CONTENT)
def agree_to_stored_data(
    body: ConsentAgreement, user_id: PasswordUserIdDep, db: DbSessionDep
) -> None:
    try:
        service.record_consent(db, user_id, body.consent_version)
    except service.OutdatedConsentError as error:
        raise outdated_consent() from error


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request, db: DbSessionDep) -> None:
    sign_out(request, db)


@router.get("/session")
def read_session(request: Request, db: DbSessionDep) -> SessionView:
    user = current_user(request, db)
    if user is None:
        return SessionView(
            stage=SessionStage.ANONYMOUS,
            username=None,
            enrolled=False,
            registration_requires_invite=bool(request.app.state.invite_code),
            public=request.app.state.public,
            consent_required=False,
        )

    return SessionView(
        stage=current_stage(request),
        username=user.username,
        enrolled=service.is_enrolled(user),
        registration_requires_invite=bool(request.app.state.invite_code),
        public=request.app.state.public,
        consent_required=request.app.state.public and not service.has_current_consent(user),
    )
