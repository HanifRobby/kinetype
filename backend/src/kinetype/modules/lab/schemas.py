from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from kinetype.modules.challenge.schemas import AttemptLabel
from kinetype.modules.keystrokes.methods import METHOD_ORDER, MethodName
from kinetype.modules.keystrokes.verifier import (
    DEFAULT_VERIFIER_SETTINGS,
    FEATURE_ORDER,
    Feature,
)


class ParameterBounds(BaseModel):
    min: float
    max: float
    step: float
    whole: bool


PARAMETER_BOUNDS = {
    "min_shared_pairs": ParameterBounds(min=1, max=80, step=1, whole=True),
    "distance_clip": ParameterBounds(min=0.5, max=10, step=0.5, whole=False),
    "mad_epsilon_ms": ParameterBounds(min=0.5, max=50, step=0.5, whole=False),
    "threshold_margin": ParameterBounds(min=0, max=0.5, step=0.01, whole=False),
    "fallback_threshold": ParameterBounds(min=0, max=1, step=0.01, whole=False),
    "outlier_gap_ms": ParameterBounds(min=200, max=5000, step=50, whole=False),
    "ratio_tolerance": ParameterBounds(min=1.05, max=3, step=0.05, whole=False),
}


def bounded(name: str) -> Any:
    bounds = PARAMETER_BOUNDS[name]
    return Field(default=getattr(DEFAULT_VERIFIER_SETTINGS, name), ge=bounds.min, le=bounds.max)


class LabParameters(BaseModel):
    min_shared_pairs: int = bounded("min_shared_pairs")
    distance_clip: float = bounded("distance_clip")
    mad_epsilon_ms: float = bounded("mad_epsilon_ms")
    threshold_margin: float = bounded("threshold_margin")
    fallback_threshold: float = bounded("fallback_threshold")
    outlier_gap_ms: float = bounded("outlier_gap_ms")
    ratio_tolerance: float = bounded("ratio_tolerance")
    features: list[Feature] = Field(default=list(FEATURE_ORDER), min_length=1, max_length=3)
    features: list[Feature] = Field(default=list(FEATURE_ORDER), min_length=1, max_length=3)
    methods: list[MethodName] = Field(default=list(METHOD_ORDER), max_length=3)
    learn_from_verified: bool = False
    poison_attempt_id: int | None = None


class LabDefaults(BaseModel):
    parameters: LabParameters
    bounds: dict[str, ParameterBounds]


class MethodThreshold(BaseModel):
    value: float
    method: Literal["leave_one_out", "fallback"]
    leave_one_out_scores: list[float | None]
    margin: float


class ThresholdReplay(MethodThreshold):
    default_value: float


class MethodAttempt(BaseModel):
    id: int
    score: float | None
    accepted: bool | None


class MethodReplay(BaseModel):
    name: MethodName
    threshold: MethodThreshold
    attempts: list[MethodAttempt]
    disagreements: list[int]


class AttemptReplay(BaseModel):
    id: int
    created_at: datetime
    original_score: float
    original_accepted: bool
    label: AttemptLabel
    new_score: float | None
    new_accepted: bool | None
    changed: bool


class AdaptiveStepReplay(BaseModel):
    attempt_id: int
    created_at: datetime
    original_score: float
    new_score: float | None
    threshold_before: float
    threshold_after: float
    learned: bool


class AdaptiveReplaySummary(BaseModel):
    initial_threshold: float
    final_threshold: float
    learned_count: int
    steps: list[AdaptiveStepReplay]


class PoisonedLaterCheck(BaseModel):
    attempt_id: int
    created_at: datetime
    label: AttemptLabel
    clean_score: float | None
    clean_accepted: bool | None
    poisoned_score: float | None
    poisoned_accepted: bool | None
    score_delta: float | None
    decision_flipped: bool


class PoisonReplaySummary(BaseModel):
    poison_attempt_id: int
    poison_created_at: datetime
    original_score: float
    threshold_before: float
    threshold_after: float
    threshold_delta: float
    later_checks: list[PoisonedLaterCheck]


class LabReplay(BaseModel):
    threshold: ThresholdReplay
    attempts: list[AttemptReplay]
    methods: list[MethodReplay]
    older_attempts: int
    missing_samples: int
    beyond_limit: int
    adaptive: AdaptiveReplaySummary | None = None
    poison: PoisonReplaySummary | None = None
