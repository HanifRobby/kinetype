from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from kinetype.modules.keystrokes.verifier import (
    ALL_FEATURES,
    DEFAULT_VERIFIER_SETTINGS,
    Feature,
)

DEFAULTS = DEFAULT_VERIFIER_SETTINGS


class LabParameters(BaseModel):
    min_shared_pairs: int = Field(default=DEFAULTS.min_shared_pairs, ge=1, le=80)
    distance_clip: float = Field(default=DEFAULTS.distance_clip, ge=0.5, le=10)
    mad_epsilon_ms: float = Field(default=DEFAULTS.mad_epsilon_ms, ge=0.5, le=50)
    threshold_margin: float = Field(default=DEFAULTS.threshold_margin, ge=0, le=0.5)
    fallback_threshold: float = Field(default=DEFAULTS.fallback_threshold, ge=0, le=1)
    outlier_gap_ms: float = Field(default=DEFAULTS.outlier_gap_ms, ge=200, le=5000)
    features: list[Feature] = Field(default=sorted(ALL_FEATURES), min_length=1, max_length=3)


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
