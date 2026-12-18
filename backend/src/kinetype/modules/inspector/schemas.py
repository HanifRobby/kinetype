from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from kinetype.modules.challenge.schemas import AttemptLabel
from kinetype.modules.keystrokes.analysis import (
    Anomaly,
    HistogramBin,
    Overlap,
    QuantizationEstimate,
)

PairStatus = Literal["used", "not_in_profile", "too_few_shared_pairs", "excluded_key", "long_pause"]


class InspectedEvent(BaseModel):
    code: str
    key: str
    down: float
    up: float
    hold_ms: float
    verifier_skips: bool


class InspectedPair(BaseModel):
    first_index: int
    pair_code: str
    label: str
    down_down_ms: float
    status: PairStatus


class Inspection(BaseModel):
    source: Literal["attempt", "sample"]
    id: int
    label: AttemptLabel | None
    created_at: datetime
    sentence: str
    typed_text: str
    events: list[InspectedEvent]
    overlaps: list[Overlap]
    down_down_histogram: list[HistogramBin]
    up_down_histogram: list[HistogramBin]
    quantization: QuantizationEstimate | None
    timestamp_resolution_ms: float
    gap_limit_ms: float
    anomalies: list[Anomaly]
    pairs: list[InspectedPair]


class SampleSummary(BaseModel):
    id: int
    created_at: datetime
    sentence: str
    key_count: int
