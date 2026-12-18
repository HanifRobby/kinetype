from fastapi import APIRouter, HTTPException, status

from kinetype.database import DbSessionDep
from kinetype.modules.challenge.schemas import AttemptResult
from kinetype.modules.profile import service
from kinetype.modules.profile.schemas import AttemptSummary, ProfileSummary
from kinetype.modules.tags import service as tags_service
from kinetype.modules.tags.schemas import AttemptTags
from kinetype.web_session import VerifiedUserIdDep

router = APIRouter(prefix="/api", tags=["profile"])


def attempt_not_found() -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found")


@router.get("/me")
def read_me(user_id: VerifiedUserIdDep, db: DbSessionDep) -> ProfileSummary:
    return service.profile_summary(db, user_id)


@router.get("/attempts")
def read_attempts(
    user_id: VerifiedUserIdDep, db: DbSessionDep, tag: str | None = None
) -> list[AttemptSummary]:
    return service.attempt_summaries(db, user_id, tag)


@router.get("/trend")
def read_trend(user_id: VerifiedUserIdDep, db: DbSessionDep) -> list[AttemptSummary]:
    return service.score_trend(db, user_id)


@router.get("/attempts/{attempt_id}")
def read_attempt(attempt_id: int, user_id: VerifiedUserIdDep, db: DbSessionDep) -> AttemptResult:
    result = service.attempt_result(db, user_id, attempt_id)
    if result is None:
        raise attempt_not_found()

    return result


@router.put("/attempts/{attempt_id}/tags")
def update_tags(
    attempt_id: int, body: AttemptTags, user_id: VerifiedUserIdDep, db: DbSessionDep
) -> AttemptTags:
    try:
        tags = service.save_tags(db, user_id, attempt_id, body.tags)
    except tags_service.InvalidTagsError as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error
    if tags is None:
        raise attempt_not_found()

    return AttemptTags(tags=tags)
