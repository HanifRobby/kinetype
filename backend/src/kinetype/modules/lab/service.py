from dataclasses import replace

from sqlmodel import Session

from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.features import extract_digraphs
from kinetype.modules.keystrokes.methods import (
    METHOD_ORDER,
    METHODS,
    MethodName,
    method_leave_one_out_scores,
)
from kinetype.modules.keystrokes.verifier import (
    DEFAULT_VERIFIER_SETTINGS,
    Sample,
    VerifierSettings,
    threshold_from,
)
from kinetype.modules.lab.schemas import (
    PARAMETER_BOUNDS,
    AttemptReplay,
    LabDefaults,
    LabParameters,
    LabReplay,
    MethodAttempt,
    MethodReplay,
    MethodThreshold,
    ThresholdReplay,
)
from kinetype.modules.samples import service as samples_service


def defaults() -> LabDefaults:
    return LabDefaults(parameters=LabParameters(), bounds=PARAMETER_BOUNDS)


def to_settings(parameters: LabParameters) -> VerifierSettings:
    return replace(
        DEFAULT_VERIFIER_SETTINGS,
        **parameters.model_dump(exclude={"features", "methods"}),
        features=frozenset(parameters.features),
    )


def method_threshold(
    name: MethodName, enrollment: list[Sample], settings: VerifierSettings
) -> MethodThreshold:
    scores = method_leave_one_out_scores(METHODS[name], enrollment, settings)
    usable_scores = [score for score in scores if score is not None]

    return MethodThreshold(
        value=threshold_from(scores, settings),
        method="leave_one_out" if len(usable_scores) >= 2 else "fallback",
        leave_one_out_scores=scores,
        margin=settings.threshold_margin,
    )


def run_method(
    name: MethodName,
    enrollment: list[Sample],
    attempts: dict[int, Sample],
    settings: VerifierSettings,
) -> MethodReplay:
    method = METHODS[name]
    profile = method.build(enrollment, settings)
    threshold = method_threshold(name, enrollment, settings)
    scores = {
        attempt_id: method.score(digraphs, profile, settings).score
        for attempt_id, digraphs in attempts.items()
    }

    return MethodReplay(
        name=name,
        threshold=threshold,
        attempts=[
            MethodAttempt(
                id=attempt_id,
                score=score,
                accepted=None if score is None else score >= threshold.value,
            )
            for attempt_id, score in scores.items()
        ],
        disagreements=[],
    )


def with_disagreements(run: MethodReplay, baseline: MethodReplay) -> MethodReplay:
    baseline_decisions = {attempt.id: attempt.accepted for attempt in baseline.attempts}

    return run.model_copy(
        update={
            "disagreements": [
                attempt.id
                for attempt in run.attempts
                if attempt.accepted != baseline_decisions[attempt.id]
            ]
        }
    )


def replay(db: Session, user_id: int, parameters: LabParameters) -> LabReplay:
    settings = to_settings(parameters)
    enrollment = enrollment_service.enrollment_digraphs(db, user_id, settings)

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
    attempt_digraphs = {
        attempt.id: extract_digraphs(
            samples_service.events_of(challenge_samples[attempt.sample_id]),
            settings.outlier_gap_ms,
        )
        for attempt in replayable_attempts
    }

    names = [name for name in METHOD_ORDER if name == "median_mad" or name in parameters.methods]
    baseline, *others = [run_method(name, enrollment, attempt_digraphs, settings) for name in names]
    baseline_attempts = {attempt.id: attempt for attempt in baseline.attempts}

    return LabReplay(
        threshold=ThresholdReplay(
            **baseline.threshold.model_dump(),
            default_value=identity_service.get_user(db, user_id).threshold,
        ),
        attempts=[
            AttemptReplay(
                id=attempt.id,
                created_at=attempt.created_at,
                original_score=attempt.score,
                original_accepted=attempt.accepted,
                label=attempt.label,
                new_score=baseline_attempts[attempt.id].score,
                new_accepted=baseline_attempts[attempt.id].accepted,
                changed=baseline_attempts[attempt.id].accepted != attempt.accepted,
            )
            for attempt in replayable_attempts
        ],
        methods=[baseline, *(with_disagreements(run, baseline) for run in others)],
        older_attempts=len(stored_attempts) - len(current_attempts),
        missing_samples=len(current_attempts) - len(replayable_attempts),
    )
