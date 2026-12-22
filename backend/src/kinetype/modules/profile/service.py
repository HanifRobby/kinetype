from datetime import timedelta

from sqlmodel import Session

from kinetype.database import utc_now
from kinetype.modules.adaptive import service as adaptive_service
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.challenge.schemas import AttemptResult
from kinetype.modules.identity import service as identity_service
from kinetype.modules.profile.schemas import AttemptSummary, ProfileSummary
from kinetype.modules.samples import service as samples_service
from kinetype.modules.tags import service as tags_service

RECENT_WINDOW = timedelta(days=7)


def profile_summary(db: Session, user_id: int) -> ProfileSummary:
    user = identity_service.get_user(db, user_id)
    counts = challenge_service.attempt_counts(db, user_id, since=utc_now() - RECENT_WINDOW)
    return ProfileSummary(
        username=user.username,
        threshold=user.threshold,
        profile_pairs=len(adaptive_service.active_profile(db, user_id)),
        enrolled_at=samples_service.enrollment_samples(db, user_id)[-1].created_at,
        attempts_total=counts.total,
        week_checks=counts.recent,
        week_verified=counts.recent_accepted,
        history_limit=challenge_service.HISTORY_LIMIT,
    )


def attempt_summaries(
    db: Session,
    user_id: int,
    tag: str | None = None,
    limit: int | None = 20,
    oldest_first: bool = False,
) -> list[AttemptSummary]:
    attempt_ids = None if tag is None else tags_service.attempt_ids_with_tag(db, user_id, tag)
    tags = tags_service.tags_by_attempt(db, user_id)
    return [
        AttemptSummary(
            id=attempt.id,
            created_at=attempt.created_at,
            score=attempt.score,
            accepted=attempt.accepted,
            tags=tags.get(attempt.id, []),
            label=attempt.label,
        )
        for attempt in challenge_service.list_attempts(
            db, user_id, limit, attempt_ids, oldest_first
        )
    ]


def score_trend(db: Session, user_id: int) -> list[AttemptSummary]:
    return attempt_summaries(db, user_id, limit=challenge_service.HISTORY_LIMIT, oldest_first=True)


def save_tags(db: Session, user_id: int, attempt_id: int, tags: list[str]) -> list[str] | None:
    if challenge_service.get_attempt(db, user_id, attempt_id) is None:
        return None

    return tags_service.set_tags(db, user_id, attempt_id, tags)


def attempt_result(db: Session, user_id: int, attempt_id: int) -> AttemptResult | None:
    attempt = challenge_service.get_attempt(db, user_id, attempt_id)
    return None if attempt is None else challenge_service.to_result(attempt)
