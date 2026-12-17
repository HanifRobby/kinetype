from dataclasses import replace

from sqlmodel import Session

from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.events import KeyEvent
from kinetype.modules.keystrokes.features import extract_digraphs
from kinetype.modules.keystrokes.verifier import (
    DEFAULT_VERIFIER_SETTINGS,
    Profile,
    VerifierSettings,
    build_profile,
    compute_threshold,
    leave_one_out_scores,
    score_attempt,
)
from kinetype.modules.lab.schemas import (
    PARAMETER_BOUNDS,
    AttemptReplay,
    LabDefaults,
    LabParameters,
    LabReplay,
    ThresholdReplay,
)
from kinetype.modules.profile.schemas import AttemptSummary
from kinetype.modules.samples import service as samples_service


def defaults() -> LabDefaults:
    return LabDefaults(parameters=LabParameters(), bounds=PARAMETER_BOUNDS)


def to_settings(parameters: LabParameters) -> VerifierSettings:
    return replace(
        DEFAULT_VERIFIER_SETTINGS,
        **parameters.model_dump(exclude={"features"}),
        features=frozenset(parameters.features),
    )


def replay_attempt(
    attempt: AttemptSummary,
    events: list[KeyEvent],
    profile: Profile,
    threshold: float,
    settings: VerifierSettings,
) -> AttemptReplay:
    digraphs = extract_digraphs(events, settings.outlier_gap_ms)
    new_score = score_attempt(digraphs, profile, settings).score
    new_accepted = None if new_score is None else new_score >= threshold
    return AttemptReplay(
        id=attempt.id,
        created_at=attempt.created_at,
        original_score=attempt.score,
        original_accepted=attempt.accepted,
        new_score=new_score,
        new_accepted=new_accepted,
        changed=new_accepted != attempt.accepted,
    )


def replay(db: Session, user_id: int, parameters: LabParameters) -> LabReplay:
    settings = to_settings(parameters)
    enrollment = enrollment_service.enrollment_digraphs(db, user_id, settings)
    profile = build_profile(enrollment)
    threshold = compute_threshold(enrollment, settings)
    scores = leave_one_out_scores(enrollment, settings)
    usable_scores = [score for score in scores if score is not None]

    challenge_samples = {
        sample.id: sample for sample in samples_service.samples_of(db, user_id, "challenge")
    }
    profile_built_at = samples_service.enrollment_samples(db, user_id)[-1].created_at
    stored_attempts = challenge_service.list_attempts(db, user_id, limit=None)
    current_attempts = [
        attempt for attempt in stored_attempts if attempt.created_at > profile_built_at
    ]
    replayable_attempts = [
        attempt for attempt in current_attempts if attempt.sample_id in challenge_samples
    ]
    attempts = [
        replay_attempt(
            AttemptSummary.model_validate(attempt, from_attributes=True),
            samples_service.events_of(challenge_samples[attempt.sample_id]),
            profile,
            threshold,
            settings,
        )
        for attempt in replayable_attempts
    ]

    return LabReplay(
        threshold=ThresholdReplay(
            value=threshold,
            default_value=identity_service.get_user(db, user_id).threshold,
            method="leave_one_out" if len(usable_scores) >= 2 else "fallback",
            leave_one_out_scores=scores,
            margin=settings.threshold_margin,
        ),
        attempts=attempts,
        older_attempts=len(stored_attempts) - len(current_attempts),
        missing_samples=len(current_attempts) - len(replayable_attempts),
    )
