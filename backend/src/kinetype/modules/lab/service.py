from dataclasses import replace

from sqlmodel import Session

from kinetype.modules.adaptive import service as adaptive_service
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.challenge.schemas import AttemptLabel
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
    ADAPTIVE_WINDOW_SIZE,
    DEFAULT_VERIFIER_SETTINGS,
    Sample,
    VerifierSettings,
    build_profile,
    compute_threshold,
    leave_one_out_scores,
    profile_window,
    score_attempt,
    threshold_from,
)
from kinetype.modules.lab.schemas import (
    PARAMETER_BOUNDS,
    AdaptiveReplaySummary,
    AdaptiveStepReplay,
    AttemptReplay,
    LabDefaults,
    LabParameters,
    LabReplay,
    MethodAttempt,
    MethodReplay,
    MethodThreshold,
    PoisonedLaterCheck,
    PoisonReplaySummary,
    ThresholdReplay,
)
from kinetype.modules.samples import service as samples_service


def defaults() -> LabDefaults:
    return LabDefaults(parameters=LabParameters(), bounds=PARAMETER_BOUNDS)


def to_settings(parameters: LabParameters) -> VerifierSettings:
    return replace(
        DEFAULT_VERIFIER_SETTINGS,
        **parameters.model_dump(
            exclude={"features", "methods", "learn_from_verified", "poison_attempt_id"}
        ),
        features=frozenset(parameters.features),
    )


def threshold_for_scores(scores: list[float | None], settings: VerifierSettings) -> MethodThreshold:
    usable_scores = [score for score in scores if score is not None]
    return MethodThreshold(
        value=threshold_from(scores, settings),
        method="leave_one_out" if len(usable_scores) >= 2 else "fallback",
        leave_one_out_scores=scores,
        margin=settings.threshold_margin,
    )


def method_threshold(
    name: MethodName, enrollment: list[Sample], settings: VerifierSettings
) -> MethodThreshold:
    scores = method_leave_one_out_scores(METHODS[name], enrollment, settings)
    return threshold_for_scores(scores, settings)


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


def replay_adaptive(
    enrollment: list[Sample],
    ordered_attempts: list[tuple[int, object, AttemptLabel, Sample]],
    settings: VerifierSettings,
    *,
    learn_verified: bool = True,
    poison_attempt_id: int | None = None,
) -> tuple[MethodReplay, AdaptiveReplaySummary]:
    learned: list[Sample] = []
    window = profile_window(enrollment, learned, ADAPTIVE_WINDOW_SIZE)
    profile = build_profile(window)
    threshold = compute_threshold(window, settings)
    initial_threshold = threshold
    steps: list[AdaptiveStepReplay] = []
    method_attempts_by_id: dict[int, MethodAttempt] = {}

    for attempt_id, attempt, label, digraphs in ordered_attempts:
        is_poisoned = attempt_id == poison_attempt_id
        new_score = score_attempt(digraphs, profile, settings).score
        new_accepted = (
            True if is_poisoned else (None if new_score is None else new_score >= threshold)
        )
        method_attempts_by_id[attempt_id] = MethodAttempt(
            id=attempt_id, score=new_score, accepted=new_accepted
        )
        threshold_before = threshold
        should_learn = is_poisoned or (
            learn_verified and adaptive_service.may_learn_check(new_accepted is True, label)
        )
        if should_learn:
            learned.append(digraphs)
            window = profile_window(enrollment, learned, ADAPTIVE_WINDOW_SIZE)
            profile = build_profile(window)
            threshold = compute_threshold(window, settings)

        steps.append(
            AdaptiveStepReplay(
                attempt_id=attempt_id,
                created_at=attempt.created_at,
                original_score=attempt.score,
                new_score=new_score,
                threshold_before=threshold_before,
                threshold_after=threshold,
                learned=should_learn,
            )
        )

    final_threshold = threshold_for_scores(leave_one_out_scores(window, settings), settings)
    baseline = MethodReplay(
        name="median_mad",
        threshold=final_threshold,
        attempts=[method_attempts_by_id[attempt_id] for attempt_id, *_ in ordered_attempts],
        disagreements=[],
    )
    summary = AdaptiveReplaySummary(
        initial_threshold=initial_threshold,
        final_threshold=threshold,
        learned_count=len(learned),
        steps=steps,
    )
    return baseline, summary


def build_poison_summary(
    poison_target: object,
    clean_baseline: MethodReplay,
    poisoned_baseline: MethodReplay,
    ordered_attempts: list[tuple[int, object, AttemptLabel, Sample]],
) -> PoisonReplaySummary:
    clean_by_id = {attempt.id: attempt for attempt in clean_baseline.attempts}
    poisoned_by_id = {attempt.id: attempt for attempt in poisoned_baseline.attempts}
    later_checks: list[PoisonedLaterCheck] = []

    for attempt_id, attempt, label, _ in ordered_attempts:
        if (attempt.created_at, attempt_id) <= (poison_target.created_at, poison_target.id):
            continue

        clean = clean_by_id[attempt_id]
        poisoned = poisoned_by_id[attempt_id]
        score_delta = (
            None
            if clean.score is None or poisoned.score is None
            else round(poisoned.score - clean.score, 2)
        )
        later_checks.append(
            PoisonedLaterCheck(
                attempt_id=attempt_id,
                created_at=attempt.created_at,
                label=label,
                clean_score=clean.score,
                clean_accepted=clean.accepted,
                poisoned_score=poisoned.score,
                poisoned_accepted=poisoned.accepted,
                score_delta=score_delta,
                decision_flipped=clean.accepted != poisoned.accepted,
            )
        )

    threshold_before = clean_baseline.threshold.value
    threshold_after = poisoned_baseline.threshold.value
    return PoisonReplaySummary(
        poison_attempt_id=poison_target.id,
        poison_created_at=poison_target.created_at,
        original_score=poison_target.score,
        threshold_before=threshold_before,
        threshold_after=threshold_after,
        threshold_delta=round(threshold_after - threshold_before, 2),
        later_checks=later_checks,
    )


def replay(db: Session, user_id: int, parameters: LabParameters) -> LabReplay:
    settings = to_settings(parameters)
    enrollment = enrollment_service.enrollment_digraphs(db, user_id, settings)

    profile_built_at = samples_service.enrollment_samples(db, user_id)[-1].created_at
    stored_attempts = challenge_service.latest_attempts(db, user_id)
    challenge_samples = {
        sample.id: sample
        for sample in samples_service.samples_by_ids(
            db, user_id, [attempt.sample_id for attempt in stored_attempts]
        )
    }
    total_attempts = challenge_service.attempt_counts(db, user_id, since=profile_built_at).total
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
    poison_target = next(
        (
            attempt
            for attempt in replayable_attempts
            if attempt.id == parameters.poison_attempt_id and attempt.label == "someone_else"
        ),
        None,
    )

    if parameters.learn_from_verified or poison_target is not None:
        chronological = sorted(
            replayable_attempts, key=lambda attempt: (attempt.created_at, attempt.id)
        )
        ordered_entries = [
            (attempt.id, attempt, attempt.label, attempt_digraphs[attempt.id])
            for attempt in chronological
        ]
        baseline, adaptive = replay_adaptive(
            enrollment,
            ordered_entries,
            settings,
            learn_verified=parameters.learn_from_verified,
            poison_attempt_id=None if poison_target is None else poison_target.id,
        )
        if poison_target is not None:
            clean_baseline, _ = replay_adaptive(
                enrollment,
                ordered_entries,
                settings,
                learn_verified=parameters.learn_from_verified,
            )
            poison = build_poison_summary(poison_target, clean_baseline, baseline, ordered_entries)
        else:
            poison = None

        others = [
            run_method(name, enrollment, attempt_digraphs, settings)
            for name in names
            if name != "median_mad"
        ]
    else:
        baseline, *others = [
            run_method(name, enrollment, attempt_digraphs, settings) for name in names
        ]
        adaptive = None
        poison = None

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
        beyond_limit=total_attempts - len(stored_attempts),
        adaptive=adaptive,
        poison=poison,
    )
