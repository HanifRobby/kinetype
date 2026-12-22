from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import Engine, text
from sqlmodel import Session, SQLModel
from starlette.middleware.sessions import SessionMiddleware

from kinetype.database import build_engine
from kinetype.migrations import run_migrations
from kinetype.modules.account.router import router as account_router
from kinetype.modules.adaptive.router import router as adaptive_router
from kinetype.modules.challenge.router import router as challenge_router
from kinetype.modules.enrollment.router import router as enrollment_router
from kinetype.modules.export.router import router as export_router
from kinetype.modules.identity.router import router as identity_router
from kinetype.modules.inspector.router import router as inspector_router
from kinetype.modules.lab.router import router as lab_router
from kinetype.modules.profile.router import router as profile_router
from kinetype.modules.sentences import service as sentences_service
from kinetype.modules.someone_else.router import router as someone_else_router
from kinetype.settings import Settings, get_settings
from kinetype.web_origin import RefuseOtherOrigins

MAX_BODY_SIZE = 1_000_000
metadata = SQLModel.metadata


def prepare_database(engine: Engine) -> bool:
    schema_is_known = run_migrations(engine)
    if schema_is_known:
        with Session(engine) as db:
            sentences_service.seed_sentences(db)

    return schema_is_known


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    prepare_database(app.state.engine)
    yield
    app.state.engine.dispose()


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()

    docs_off = {"docs_url": None, "redoc_url": None, "openapi_url": None}
    app = FastAPI(
        title="KineType",
        lifespan=lifespan,
        max_body_size=MAX_BODY_SIZE,
        **(docs_off if settings.public else {}),
    )
    app.state.engine = build_engine(settings.database_url)
    app.state.public = settings.public
    app.state.invite_code = settings.invite_code
    app.add_middleware(
        SessionMiddleware,
        secret_key=settings.secret_key,
        same_site="lax",
        https_only=settings.public,
    )
    app.add_middleware(RefuseOtherOrigins)

    @app.exception_handler(RequestValidationError)
    def validation_error_without_input(
        _request: Request, error: RequestValidationError
    ) -> JSONResponse:
        errors = [
            {key: value for key, value in item.items() if key != "input"} for item in error.errors()
        ]
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={"detail": jsonable_encoder(errors)},
        )

    app.include_router(identity_router)
    app.include_router(account_router)
    app.include_router(enrollment_router)
    app.include_router(challenge_router)
    app.include_router(profile_router)
    app.include_router(adaptive_router)
    app.include_router(lab_router)
    app.include_router(inspector_router)
    app.include_router(export_router)
    app.include_router(someone_else_router)

    @app.get("/api/health")
    def health() -> dict[str, str]:
        try:
            with app.state.engine.connect() as connection:
                connection.execute(text("SELECT 1"))
        except Exception as error:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database unavailable",
            ) from error

        return {"status": "ok"}

    if settings.frontend_dist:
        app.frontend("/", directory=settings.frontend_dist)

    return app
