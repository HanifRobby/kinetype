from datetime import timedelta

from sqlmodel import Session

from kinetype.database import utc_now
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.challenge.schemas import AttemptResult
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.profile.schemas import AttemptSummary, ProfileSummary
from kinetype.modules.samples import service as samples_service

RECENT_WINDOW = timedelta(days=7)


def profile_summary(db: Session, user_id: int) -> ProfileSummary:
    user = identity_service.get_user(db, user_id)
    week_start = utc_now() - RECENT_WINDOW
    return ProfileSummary(
        username=user.username,
        threshold=user.threshold,
        profile_pairs=len(enrollment_service.load_profile(db, user_id)),
        enrolled_at=samples_service.enrollment_samples(db, user_id)[-1].created_at,
        attempts_total=challenge_service.count_attempts(db, user_id),
        week_checks=challenge_service.count_attempts(db, user_id, since=week_start),
        week_verified=challenge_service.count_attempts(
            db, user_id, since=week_start, accepted_only=True
        ),
    )


def attempt_summaries(db: Session, user_id: int) -> list[AttemptSummary]:
    return [
        AttemptSummary(
            id=attempt.id,
            created_at=attempt.created_at,
            score=attempt.score,
            accepted=attempt.accepted,
        )
        for attempt in challenge_service.list_attempts(db, user_id)
    ]


def attempt_result(db: Session, user_id: int, attempt_id: int) -> AttemptResult | None:
    attempt = challenge_service.get_attempt(db, user_id, attempt_id)
    return None if attempt is None else challenge_service.to_result(attempt)
