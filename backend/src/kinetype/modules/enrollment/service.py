import random
from datetime import datetime

from sqlmodel import Session

from kinetype.modules.account import service as account_service
from kinetype.modules.adaptive import service as adaptive_service
from kinetype.modules.enrollment.schemas import EnrollmentProgress, EnrollmentStep, TypingSubmission
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.events import validate_events, validate_keys_for_text
from kinetype.modules.keystrokes.features import DigraphTiming, extract_digraphs
from kinetype.modules.keystrokes.typos import TYPO_RATIO, count_typos, max_typos_for
from kinetype.modules.keystrokes.verifier import (
    DEFAULT_VERIFIER_SETTINGS,
    VerifierSettings,
    compute_threshold,
)
from kinetype.modules.samples import service as samples_service
from kinetype.modules.sentences import service as sentences_service

REQUIRED_SAMPLES = DEFAULT_VERIFIER_SETTINGS.enrollment_samples


class EnrollmentClosedError(Exception):
    pass


class UnusableSentenceError(Exception):
    pass


class TooManyTyposError(Exception):
    pass


def enrollment_digraphs(
    db: Session, user_id: int, settings: VerifierSettings = DEFAULT_VERIFIER_SETTINGS
) -> list[dict[str, list[DigraphTiming]]]:
    return samples_service.digraphs_of(
        samples_service.enrollment_samples(db, user_id), settings.outlier_gap_ms
    )


def next_step(db: Session, user_id: int, rng: random.Random | None = None) -> EnrollmentStep:
    used_ids = samples_service.sentence_ids_used(db, user_id, "enroll")
    if len(used_ids) >= REQUIRED_SAMPLES:
        return EnrollmentStep(
            sentence_id=None, text=None, completed=len(used_ids), required=REQUIRED_SAMPLES
        )

    sentence = sentences_service.pick_sentence(db, excluded_ids=used_ids, rng=rng)
    return EnrollmentStep(
        sentence_id=sentence.id,
        text=sentence.text,
        completed=len(used_ids),
        required=REQUIRED_SAMPLES,
    )


def profile_threshold(
    db: Session, user_id: int, submitted_digraphs: dict[str, list[DigraphTiming]]
) -> float:
    return compute_threshold([*enrollment_digraphs(db, user_id), submitted_digraphs])


def submit_sample(
    db: Session, user_id: int, submission: TypingSubmission, created_at: datetime | None = None
) -> EnrollmentProgress:
    used_ids = samples_service.sentence_ids_used(db, user_id, "enroll")
    user = identity_service.get_user(db, user_id)
    if identity_service.is_enrolled(user) or len(used_ids) >= REQUIRED_SAMPLES:
        raise EnrollmentClosedError

    sentence = sentences_service.get_sentence(db, submission.sentence_id)
    if sentence is None or sentence.id in used_ids:
        raise UnusableSentenceError

    validate_events(submission.events, submission.typed_text, sentence.text)
    max_typos = max_typos_for(sentence.text, TYPO_RATIO)
    if count_typos(submission.typed_text, sentence.text) > max_typos:
        raise TooManyTyposError

    validate_keys_for_text(submission.events, submission.typed_text, max_typos)
    digraphs = extract_digraphs(submission.events, DEFAULT_VERIFIER_SETTINGS.outlier_gap_ms)
    samples_service.refuse_stored_timings(db, user_id, digraphs)
    completed = len(used_ids) + 1
    profile_ready = completed == REQUIRED_SAMPLES
    threshold = profile_threshold(db, user_id, digraphs) if profile_ready else None

    samples_service.add_sample(
        db, user_id, sentence.id, "enroll", submission.typed_text, submission.events, created_at
    )
    if threshold is None:
        db.commit()
    else:
        identity_service.set_threshold(db, user_id, threshold)

    return EnrollmentProgress(
        completed=completed, required=REQUIRED_SAMPLES, profile_ready=profile_ready
    )


def reset_enrollment(db: Session, user_id: int, delete_history: bool) -> None:
    identity_service.lock_user(db, user_id)
    if delete_history:
        account_service.delete_typing_data(db, user_id)
    else:
        adaptive_service.clear_learned(db, user_id)
        samples_service.delete_enrollment_samples(db, user_id)
        sentences_service.forget_issued(db, user_id)

    identity_service.clear_enrollment(db, user_id)
