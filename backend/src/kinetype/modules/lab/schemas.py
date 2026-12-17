from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from kinetype.modules.keystrokes.verifier import (
    ALL_FEATURES,
    DEFAULT_VERIFIER_SETTINGS,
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
    features: list[Feature] = Field(default=sorted(ALL_FEATURES), min_length=1, max_length=3)


class LabDefaults(BaseModel):
    parameters: LabParameters
    bounds: dict[str, ParameterBounds]


class ThresholdReplay(BaseModel):
    value: float
    default_value: float
    method: Literal["leave_one_out", "fallback"]
    leave_one_out_scores: list[float | None]
    margin: float


class AttemptReplay(BaseModel):
    id: int
    created_at: datetime
    original_score: float
    original_accepted: bool
    new_score: float | None
    new_accepted: bool | None
    changed: bool


class LabReplay(BaseModel):
    threshold: ThresholdReplay
    attempts: list[AttemptReplay]
    older_attempts: int
    missing_samples: int
