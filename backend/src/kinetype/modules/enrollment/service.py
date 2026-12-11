from sqlmodel import Session

from kinetype.modules.enrollment.schemas import EnrollmentProgress, EnrollmentStep, TypingSubmission
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.events import validate_events
from kinetype.modules.keystrokes.features import DigraphTiming, extract_digraphs
from kinetype.modules.keystrokes.typos import TYPO_RATIO, count_typos, max_typos_for
from kinetype.modules.keystrokes.verifier import (
    DEFAULT_VERIFIER_SETTINGS,
    Profile,
    build_profile,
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


def enrollment_digraphs(db: Session, user_id: int) -> list[dict[str, list[DigraphTiming]]]:
    return [
        extract_digraphs(
            samples_service.events_of(sample), DEFAULT_VERIFIER_SETTINGS.outlier_gap_ms
        )
        for sample in samples_service.enrollment_samples(db, user_id)
    ]


def next_step(db: Session, user_id: int) -> EnrollmentStep:
    used_ids = samples_service.sentence_ids_used(db, user_id, "enroll")
    if len(used_ids) >= REQUIRED_SAMPLES:
        return EnrollmentStep(
            sentence_id=None, text=None, completed=len(used_ids), required=REQUIRED_SAMPLES
        )

    sentence = sentences_service.pick_sentence(db, excluded_ids=used_ids)
    return EnrollmentStep(
        sentence_id=sentence.id,
        text=sentence.text,
        completed=len(used_ids),
        required=REQUIRED_SAMPLES,
    )


def submit_sample(db: Session, user_id: int, submission: TypingSubmission) -> EnrollmentProgress:
    used_ids = samples_service.sentence_ids_used(db, user_id, "enroll")
    user = identity_service.get_user(db, user_id)
    if identity_service.is_enrolled(user) or len(used_ids) >= REQUIRED_SAMPLES:
        raise EnrollmentClosedError

    sentence = sentences_service.get_sentence(db, submission.sentence_id)
    if sentence is None or sentence.id in used_ids:
        raise UnusableSentenceError

    validate_events(submission.events, submission.typed_text, sentence.text)
    if count_typos(submission.typed_text, sentence.text) > max_typos_for(sentence.text, TYPO_RATIO):
        raise TooManyTyposError

    samples_service.save_sample(
        db, user_id, sentence.id, "enroll", submission.typed_text, submission.events
    )

    completed = len(used_ids) + 1
    profile_ready = completed == REQUIRED_SAMPLES
    if profile_ready:
        threshold = compute_threshold(enrollment_digraphs(db, user_id))
        identity_service.set_threshold(db, user_id, threshold)

    return EnrollmentProgress(
        completed=completed, required=REQUIRED_SAMPLES, profile_ready=profile_ready
    )


def reset_enrollment(db: Session, user_id: int) -> None:
    samples_service.delete_enrollment_samples(db, user_id)
    identity_service.set_threshold(db, user_id, None)


def load_profile(db: Session, user_id: int) -> Profile:
    return build_profile(enrollment_digraphs(db, user_id))
