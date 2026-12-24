import random
from dataclasses import asdict
from datetime import datetime, timedelta

from sqlalchemy.orm import defer
from sqlmodel import Session, col, delete, func, select

from kinetype.database import utc_now
from kinetype.modules.adaptive import service as adaptive_service
from kinetype.modules.challenge.models import Attempt
from kinetype.modules.challenge.schemas import (
    AttemptCounts,
    AttemptLabel,
    AttemptResult,
    ChallengeSentence,
    IssuedSentence,
    PairComparisonView,
    Verdict,
)
from kinetype.modules.check_limits import service as check_limits_service
from kinetype.modules.enrollment.schemas import TypingSubmission
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.events import (
    InvalidEventsError,
    validate_events,
    validate_scored_pairs,
)
from kinetype.modules.keystrokes.features import extract_digraphs
from kinetype.modules.keystrokes.typos import TYPO_RATIO, count_typos, max_typos_for
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS, score_attempt
from kinetype.modules.samples import service as samples_service
from kinetype.modules.sentences import service as sentences_service

HISTORY_LIMIT = 2000
DAILY_CHECKS = 500
DAILY_WINDOW = timedelta(hours=24)
PURPOSES: dict[AttemptLabel, sentences_service.SentencePurpose] = {
    "owner": "check",
    "someone_else": "someone_else",
}


class NotEnrolledError(Exception):
    pass


class DailyChecksError(Exception):
    def __init__(self, wait: timedelta) -> None:
        super().__init__(wait)
        self.wait = wait


def refuse_over_daily_checks(db: Session, user_id: int) -> None:
    oldest_counted = db.exec(
        select(Attempt.created_at)
        .where(Attempt.user_id == user_id)
        .order_by(col(Attempt.created_at).desc())
        .offset(DAILY_CHECKS - 1)
        .limit(1)
    ).first()
    if oldest_counted is None:
        return

    wait = oldest_counted + DAILY_WINDOW - utc_now()
    if wait > timedelta(0):
        raise DailyChecksError(wait)


def require_threshold(db: Session, user_id: int) -> float:
    user = identity_service.get_user(db, user_id)
    if not identity_service.is_enrolled(user):
        raise NotEnrolledError

    return user.threshold


def issue_sentence(
    db: Session,
    user_id: int,
    purpose: sentences_service.SentencePurpose,
    rng: random.Random | None = None,
) -> IssuedSentence:
    require_threshold(db, user_id)
    enrollment_ids = samples_service.sentence_ids_used(db, user_id, "enroll")
    identity_service.lock_user(db, user_id)
    sentence = sentences_service.present_sentence(db, user_id, purpose, enrollment_ids, rng)
    return IssuedSentence(
        sentence_id=sentence.id,
        text=sentence.text,
        max_typos=max_typos_for(sentence.text, TYPO_RATIO),
    )


def issue_challenge(
    db: Session, user_id: int, tries: check_limits_service.TryState
) -> ChallengeSentence:
    return ChallengeSentence(
        **issue_sentence(db, user_id, "check").model_dump(),
        attempts_left=tries.attempts_left,
        wait_seconds=tries.wait_seconds,
    )


def use_up_sentence(
    db: Session, user_id: int, purpose: sentences_service.SentencePurpose, sentence_id: int
) -> None:
    identity_service.lock_user(db, user_id)
    sentences_service.use_up(db, user_id, purpose, sentence_id)


def check_attempt(
    db: Session,
    user_id: int,
    submission: TypingSubmission,
    created_at: datetime | None = None,
    label: AttemptLabel = "owner",
    count_try: bool = False,
) -> tuple[Verdict, AttemptResult | None]:
    threshold = require_threshold(db, user_id)
    if count_try:
        check_limits_service.refuse_during_wait(db, user_id)

    purpose = PURPOSES[label]
    sentence = sentences_service.issued_sentence(db, user_id, purpose, submission.sentence_id)
    validate_events(submission.events, submission.typed_text, sentence.text)
    max_typos = max_typos_for(sentence.text, TYPO_RATIO)
    if count_typos(submission.typed_text, sentence.text) > max_typos:
        return "too_many_typos", None

    digraphs = extract_digraphs(submission.events, DEFAULT_VERIFIER_SETTINGS.outlier_gap_ms)
    scored = score_attempt(digraphs, adaptive_service.active_profile(db, user_id))
    if scored.score is None:
        use_up_sentence(db, user_id, purpose, sentence.id)
        if count_try:
            check_limits_service.start_try(db, user_id)

        return "not_enough_data", None

    scored_pairs = {
        comparison.pair_code: digraphs[comparison.pair_code] for comparison in scored.comparisons
    }
    try:
        validate_scored_pairs(submission.events, submission.typed_text, max_typos, scored_pairs)
        samples_service.refuse_stored_timings(db, user_id, scored_pairs)
    except InvalidEventsError:
        sentences_service.issued_sentence(db, user_id, purpose, sentence.id)
        raise

    use_up_sentence(db, user_id, purpose, sentence.id)
    if count_try:
        check_limits_service.start_try(db, user_id)

    sample = samples_service.save_sample(
        db, user_id, sentence.id, "challenge", submission.typed_text, submission.events, created_at
    )

    identity_service.lock_user(db, user_id)
    attempt = Attempt(
        user_id=user_id,
        sample_id=sample.id,
        score=scored.score,
        threshold=threshold,
        accepted=scored.score >= threshold,
        label=label,
        created_at=created_at or utc_now(),
        details={
            "shared_pairs": scored.shared_pairs,
            "pairs_within_range": scored.pairs_within_range,
            "pace_ratio": scored.pace_ratio,
            "comparisons": [asdict(comparison) for comparison in scored.comparisons],
        },
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)
    adaptive_service.learn_from_attempt(
        db,
        user_id,
        attempt_id=attempt.id,
        sample_id=sample.id,
        accepted=attempt.accepted,
        created_at=attempt.created_at,
        label=attempt.label,
    )
    if count_try and attempt.accepted:
        check_limits_service.clear(db, user_id)

    return ("accepted" if attempt.accepted else "rejected"), to_result(attempt)


def list_attempts(
    db: Session,
    user_id: int,
    limit: int | None = 20,
    attempt_ids: set[int] | None = None,
    oldest_first: bool = False,
    with_details: bool = False,
) -> list[Attempt]:
    newest_first = (col(Attempt.created_at).desc(), col(Attempt.id).desc())
    query = select(Attempt).where(Attempt.user_id == user_id).order_by(*newest_first).limit(limit)
    if not with_details:
        query = query.options(defer(Attempt.details))

    if attempt_ids is not None:
        query = query.where(col(Attempt.id).in_(attempt_ids))

    attempts = list(db.exec(query).all())
    return attempts[::-1] if oldest_first else attempts


def latest_attempts(db: Session, user_id: int) -> list[Attempt]:
    return list_attempts(db, user_id, HISTORY_LIMIT)


def all_attempt_ids(db: Session, user_id: int) -> list[int]:
    query = select(Attempt.id).where(Attempt.user_id == user_id)
    return list(db.exec(query.order_by(col(Attempt.created_at), col(Attempt.id))).all())


def delete_attempts(db: Session, user_id: int) -> None:
    db.exec(delete(Attempt).where(col(Attempt.user_id) == user_id))


def attempt_counts(db: Session, user_id: int, since: datetime) -> AttemptCounts:
    is_recent = col(Attempt.created_at) >= since
    is_owner = col(Attempt.label) == "owner"
    query = select(
        func.count(),
        func.count().filter(is_recent, is_owner),
        func.count().filter(is_recent, is_owner, col(Attempt.accepted).is_(True)),
    ).where(Attempt.user_id == user_id)
    total, recent, recent_accepted = db.exec(query).one()
    return AttemptCounts(total=total, recent=recent, recent_accepted=recent_accepted)


def get_attempt(db: Session, user_id: int, attempt_id: int) -> Attempt | None:
    attempt = db.get(Attempt, attempt_id)
    return attempt if attempt is not None and attempt.user_id == user_id else None


def to_result(attempt: Attempt) -> AttemptResult:
    return AttemptResult(
        id=attempt.id,
        created_at=attempt.created_at,
        score=attempt.score,
        threshold=attempt.threshold,
        accepted=attempt.accepted,
        label=attempt.label,
        shared_pairs=attempt.details["shared_pairs"],
        pairs_within_range=attempt.details["pairs_within_range"],
        pace_ratio=attempt.details["pace_ratio"],
        pairs=[PairComparisonView(**pair) for pair in attempt.details["comparisons"]],
    )


def compared_pair_codes(attempt: Attempt) -> set[str]:
    return {pair["pair_code"] for pair in attempt.details.get("comparisons", [])}
