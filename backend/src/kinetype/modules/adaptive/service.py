from datetime import datetime

from sqlmodel import Session, col, delete, select

from kinetype.modules.adaptive.models import LearnedCheck
from kinetype.modules.adaptive.schemas import AdaptiveProfileState, ProfileChangeView
from kinetype.modules.challenge.schemas import AttemptLabel
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.verifier import (
    ADAPTIVE_WINDOW_SIZE,
    DEFAULT_VERIFIER_SETTINGS,
    Profile,
    Sample,
    VerifierSettings,
    build_profile,
    learning_scores,
    profile_window,
    threshold_from,
)
from kinetype.modules.samples import service as samples_service
from kinetype.modules.sentences import service as sentences_service


def may_learn_check(accepted: bool, label: AttemptLabel = "owner") -> bool:
    return accepted and label != "someone_else"


def learned_checks(db: Session, user_id: int) -> list[LearnedCheck]:
    query = (
        select(LearnedCheck).where(LearnedCheck.user_id == user_id).order_by(col(LearnedCheck.id))
    )
    return list(db.exec(query).all())


def learned_ids_in_use(db: Session, user_id: int) -> list[int]:
    if not identity_service.is_learning_enabled(db, user_id):
        return []

    return [row.sample_id for row in learned_checks(db, user_id)]


def threshold_with_learned(db: Session, user_id: int, learned_ids: list[int]) -> float:
    enrollment = samples_service.enrollment_samples(db, user_id)
    learned = samples_service.samples_by_ids(db, user_id, learned_ids[-ADAPTIVE_WINDOW_SIZE:])
    gap_ms = DEFAULT_VERIFIER_SETTINGS.outlier_gap_ms
    scores = learning_scores(
        samples_service.digraphs_of(enrollment, gap_ms),
        samples_service.digraphs_of(learned, gap_ms),
    )
    return threshold_from(scores, DEFAULT_VERIFIER_SETTINGS)


def active_digraphs(
    db: Session, user_id: int, settings: VerifierSettings = DEFAULT_VERIFIER_SETTINGS
) -> list[Sample]:
    enrollment = samples_service.enrollment_samples(db, user_id)
    learned_ids = learned_ids_in_use(db, user_id)[-ADAPTIVE_WINDOW_SIZE:]
    learned = samples_service.samples_by_ids(db, user_id, learned_ids)
    window = profile_window(enrollment, learned)
    return samples_service.digraphs_of(window, settings.outlier_gap_ms)


def active_profile(
    db: Session, user_id: int, settings: VerifierSettings = DEFAULT_VERIFIER_SETTINGS
) -> Profile:
    return build_profile(active_digraphs(db, user_id, settings))


def learn_from_attempt(
    db: Session,
    user_id: int,
    attempt_id: int,
    sample_id: int,
    accepted: bool,
    created_at: datetime,
    label: AttemptLabel = "owner",
) -> LearnedCheck | None:
    if not identity_service.is_learning_enabled(db, user_id):
        return None

    if not may_learn_check(accepted, label):
        return None

    user = identity_service.get_user(db, user_id)
    if user.threshold is None:
        return None

    threshold_before = user.threshold
    learned_ids = [row.sample_id for row in learned_checks(db, user_id)]
    threshold_after = threshold_with_learned(db, user_id, [*learned_ids, sample_id])

    identity_service.lock_user(db, user_id)
    change = LearnedCheck(
        user_id=user_id,
        attempt_id=attempt_id,
        sample_id=sample_id,
        threshold_before=threshold_before,
        threshold_after=threshold_after,
        created_at=created_at,
    )
    db.add(change)
    identity_service.set_threshold(db, user_id, threshold_after)
    db.refresh(change)
    return change


def clear_learned(db: Session, user_id: int) -> None:
    db.exec(delete(LearnedCheck).where(col(LearnedCheck.user_id) == user_id))


def reset_to_enrollment(db: Session, user_id: int) -> AdaptiveProfileState:
    identity_service.lock_user(db, user_id)
    clear_learned(db, user_id)
    sentences_service.forget_issued(db, user_id)
    db.commit()
    if samples_service.enrollment_samples(db, user_id):
        identity_service.set_threshold(db, user_id, threshold_with_learned(db, user_id, []))

    return profile_state(db, user_id)


def set_learning_enabled(db: Session, user_id: int, enabled: bool) -> AdaptiveProfileState:
    identity_service.set_learning_enabled(db, user_id, enabled)
    if identity_service.get_user(db, user_id).threshold is not None:
        learned_ids = learned_ids_in_use(db, user_id)
        identity_service.set_threshold(
            db, user_id, threshold_with_learned(db, user_id, learned_ids)
        )

    return profile_state(db, user_id)


def profile_state(db: Session, user_id: int) -> AdaptiveProfileState:
    user = identity_service.get_user(db, user_id)
    enrollment = samples_service.enrollment_samples(db, user_id)
    rows = learned_checks(db, user_id)
    sentence_ids = samples_service.challenge_sentence_ids(db, user_id) if rows else {}

    changes: list[ProfileChangeView] = []
    for row in reversed(rows):
        sentence_id = sentence_ids.get(row.sample_id)
        sentence = None if sentence_id is None else sentences_service.get_sentence(db, sentence_id)
        changes.append(
            ProfileChangeView(
                id=row.id,
                attempt_id=row.attempt_id,
                created_at=row.created_at,
                threshold_before=row.threshold_before,
                threshold_after=row.threshold_after,
                sentence="" if sentence is None else sentence.text,
            )
        )

    return AdaptiveProfileState(
        learn_from_verified=user.learn_from_verified,
        window_size=ADAPTIVE_WINDOW_SIZE,
        enrollment_count=len(enrollment),
        learned_count=len(rows),
        active_count=len(active_digraphs(db, user_id)),
        current_threshold=0.0 if user.threshold is None else user.threshold,
        profile_pairs=len(active_profile(db, user_id)),
        changes=changes,
    )
