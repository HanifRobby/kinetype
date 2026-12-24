from dataclasses import dataclass, replace
from datetime import datetime

from sqlmodel import Session

from kinetype.modules.adaptive import service as adaptive_service
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.challenge.schemas import AttemptLabel
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.identity import service as identity_service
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
    build_profile,
    learning_scores,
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


@dataclass(frozen=True)
class ReplayableAttempt:
    id: int
    sample_id: int
    created_at: datetime
    score: float
    accepted: bool
    label: AttemptLabel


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


class MethodRun:
    def __init__(
        self, name: MethodName, enrollment: list[Sample], settings: VerifierSettings
    ) -> None:
        self.name = name
        self.settings = settings
        self.method = METHODS[name]
        self.profile = self.method.build(enrollment, settings)
        self.threshold = method_threshold(name, enrollment, settings)
        self.attempts: dict[int, MethodAttempt] = {}

    def add(self, attempt: ReplayableAttempt, digraphs: Sample) -> None:
        score = self.method.score(digraphs, self.profile, self.settings).score
        self.attempts[attempt.id] = MethodAttempt(
            id=attempt.id,
            score=score,
            accepted=None if score is None else score >= self.threshold.value,
        )

    def result(self, attempt_ids: list[int]) -> MethodReplay:
        return MethodReplay(
            name=self.name,
            threshold=self.threshold,
            attempts=[self.attempts[attempt_id] for attempt_id in attempt_ids],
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


class AdaptiveRun:
    def __init__(
        self,
        enrollment: list[Sample],
        settings: VerifierSettings,
        learn_verified: bool = True,
        poison_attempt_id: int | None = None,
    ) -> None:
        self.settings = settings
        self.learn_verified = learn_verified
        self.poison_attempt_id = poison_attempt_id
        self.steps: list[AdaptiveStepReplay] = []
        self.attempts: dict[int, MethodAttempt] = {}
        self.enrollment = enrollment
        self.learned: list[Sample] = []
        self.enrollment_scores = leave_one_out_scores(enrollment, settings)
        self.rebuild()
        self.initial_threshold = self.threshold

    def rebuild(self) -> None:
        self.profile = build_profile(profile_window(self.enrollment, self.learned))
        self.scores = learning_scores(
            self.enrollment, self.learned, self.settings, self.enrollment_scores
        )
        self.threshold = threshold_from(self.scores, self.settings)

    def add(self, attempt: ReplayableAttempt, digraphs: Sample) -> None:
        is_poisoned = attempt.id == self.poison_attempt_id
        new_score = score_attempt(digraphs, self.profile, self.settings).score
        new_accepted = (
            True if is_poisoned else (None if new_score is None else new_score >= self.threshold)
        )
        self.attempts[attempt.id] = MethodAttempt(
            id=attempt.id, score=new_score, accepted=new_accepted
        )
        threshold_before = self.threshold
        should_learn = is_poisoned or (
            self.learn_verified
            and adaptive_service.may_learn_check(new_accepted is True, attempt.label)
        )
        if should_learn:
            self.learned.append(digraphs)
            self.rebuild()

        self.steps.append(
            AdaptiveStepReplay(
                attempt_id=attempt.id,
                created_at=attempt.created_at,
                original_score=attempt.score,
                new_score=new_score,
                threshold_before=threshold_before,
                threshold_after=self.threshold,
                learned=should_learn,
            )
        )

    def result(self) -> MethodReplay:
        return MethodReplay(
            name="median_mad",
            threshold=threshold_for_scores(self.scores, self.settings),
            attempts=list(self.attempts.values()),
            disagreements=[],
        )

    def summary(self) -> AdaptiveReplaySummary:
        return AdaptiveReplaySummary(
            initial_threshold=self.initial_threshold,
            final_threshold=self.threshold,
            learned_count=sum(step.learned for step in self.steps),
            steps=self.steps,
        )


def build_poison_summary(
    poison_target: ReplayableAttempt,
    clean_baseline: MethodReplay,
    poisoned_baseline: MethodReplay,
    ordered_attempts: list[ReplayableAttempt],
) -> PoisonReplaySummary:
    clean_by_id = {attempt.id: attempt for attempt in clean_baseline.attempts}
    poisoned_by_id = {attempt.id: attempt for attempt in poisoned_baseline.attempts}
    later_checks: list[PoisonedLaterCheck] = []

    for attempt in ordered_attempts:
        if (attempt.created_at, attempt.id) <= (poison_target.created_at, poison_target.id):
            continue

        clean = clean_by_id[attempt.id]
        poisoned = poisoned_by_id[attempt.id]
        score_delta = (
            None
            if clean.score is None or poisoned.score is None
            else round(poisoned.score - clean.score, 2)
        )
        later_checks.append(
            PoisonedLaterCheck(
                attempt_id=attempt.id,
                created_at=attempt.created_at,
                label=attempt.label,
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
    stored_attempts = [
        ReplayableAttempt(
            id=attempt.id,
            sample_id=attempt.sample_id,
            created_at=attempt.created_at,
            score=attempt.score,
            accepted=attempt.accepted,
            label=attempt.label,
        )
        for attempt in challenge_service.latest_attempts(db, user_id)
    ]
    sentence_ids = samples_service.challenge_sentence_ids(db, user_id)
    total_attempts = challenge_service.attempt_counts(db, user_id, since=profile_built_at).total
    current_attempts = [
        attempt for attempt in stored_attempts if attempt.created_at > profile_built_at
    ]
    replayable_attempts = [
        attempt for attempt in current_attempts if attempt.sample_id in sentence_ids
    ]
    default_threshold = identity_service.get_user(db, user_id).threshold

    names = [name for name in METHOD_ORDER if name == "median_mad" or name in parameters.methods]
    poison_target = next(
        (
            attempt
            for attempt in replayable_attempts
            if attempt.id == parameters.poison_attempt_id and attempt.label == "someone_else"
        ),
        None,
    )
    learns = parameters.learn_from_verified or poison_target is not None
    method_runs = [
        MethodRun(name, enrollment, settings)
        for name in names
        if name != "median_mad" or not learns
    ]
    adaptive_run = (
        AdaptiveRun(
            enrollment,
            settings,
            learn_verified=parameters.learn_from_verified,
            poison_attempt_id=None if poison_target is None else poison_target.id,
        )
        if learns
        else None
    )
    clean_run = (
        AdaptiveRun(enrollment, settings, learn_verified=parameters.learn_from_verified)
        if poison_target is not None
        else None
    )

    chronological = sorted(
        replayable_attempts, key=lambda attempt: (attempt.created_at, attempt.id)
    )
    attempts_by_sample = {attempt.sample_id: attempt for attempt in chronological}
    runs = [run for run in (*method_runs, adaptive_run, clean_run) if run is not None]
    for sample_id, digraphs in samples_service.digraphs_by_sample(
        db, user_id, list(attempts_by_sample), settings.outlier_gap_ms
    ):
        for run in runs:
            run.add(attempts_by_sample[sample_id], digraphs)

    attempt_ids = [attempt.id for attempt in replayable_attempts]
    results = [run.result(attempt_ids) for run in method_runs]
    if adaptive_run is not None:
        results.insert(0, adaptive_run.result())

    baseline, *others = results
    adaptive = None if adaptive_run is None else adaptive_run.summary()
    poison = (
        None
        if poison_target is None or clean_run is None
        else build_poison_summary(poison_target, clean_run.result(), baseline, chronological)
    )

    baseline_attempts = {attempt.id: attempt for attempt in baseline.attempts}

    return LabReplay(
        threshold=ThresholdReplay(
            **baseline.threshold.model_dump(),
            default_value=default_threshold,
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
