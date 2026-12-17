import math
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass
from itertools import pairwise
from typing import Literal

from kinetype.modules.keystrokes.events import KeyEvent
from kinetype.modules.keystrokes.features import (
    SkipReason,
    is_long_pause,
    is_modifier,
    pair_code,
    pair_label,
    skip_reason,
)

MIN_QUANTIZATION_INTERVALS = 30
TIMER_RATES_HZ = (30, 60, 64, 75, 120, 144)
STEP_CANDIDATES_MS = sorted(
    {1 + index * 0.25 for index in range(137)} | {1000 / rate for rate in TIMER_RATES_HZ}
)
MIN_PHASE_CONCENTRATION = 0.6
HARMONIC_RATIO = 1.5
RESOLUTIONS_MS = (1, 0.1, 0.01, 0.001)
RESOLUTION_TOLERANCE = 0.01

AnomalyKind = Literal["zero_hold", "modifier", "backspace", "dead_or_unidentified", "long_pause"]


@dataclass(frozen=True)
class Overlap:
    first_index: int
    second_index: int
    overlap_ms: float


@dataclass(frozen=True)
class HistogramBin:
    start_ms: float
    count: int


@dataclass(frozen=True)
class QuantizationEstimate:
    step_ms: float | None
    concentration: float
    interval_count: int


@dataclass(frozen=True)
class PairDecision:
    first_index: int
    pair_code: str
    label: str
    down_down_ms: float
    skip_reason: SkipReason | None


@dataclass(frozen=True)
class Anomaly:
    kind: AnomalyKind
    event_indices: list[int]
    verifier_skips: bool


def hold_times(events: list[KeyEvent]) -> list[float]:
    return [event.up - event.down for event in events]


def find_overlaps(events: list[KeyEvent]) -> list[Overlap]:
    overlaps = [
        Overlap(index, index + 1, min(first.up, second.up) - second.down)
        for index, (first, second) in enumerate(pairwise(events))
    ]
    return [overlap for overlap in overlaps if overlap.overlap_ms > 0]


def down_down_intervals(events: list[KeyEvent]) -> list[float]:
    return [second.down - first.down for first, second in pairwise(events)]


def up_down_intervals(events: list[KeyEvent]) -> list[float]:
    return [second.down - first.up for first, second in pairwise(events)]


def interval_histogram(values: list[float], bin_ms: float) -> list[HistogramBin]:
    counts = Counter(math.floor(value / bin_ms) * bin_ms for value in values)
    return [HistogramBin(start, counts[start]) for start in sorted(counts)]


def phase_concentration(values: list[float], step_ms: float) -> float:
    angles = [2 * math.pi * value / step_ms for value in values]
    return math.hypot(sum(map(math.cos, angles)), sum(map(math.sin, angles))) / len(values)


def estimate_quantization(intervals: list[float]) -> QuantizationEstimate | None:
    values = [value for value in intervals if value > 0]
    if len(values) < MIN_QUANTIZATION_INTERVALS:
        return None

    concentrations = {step: phase_concentration(values, step) for step in STEP_CANDIDATES_MS}
    strong_steps = [
        step for step in STEP_CANDIDATES_MS if concentrations[step] >= MIN_PHASE_CONCENTRATION
    ]
    if not strong_steps:
        return QuantizationEstimate(None, round(max(concentrations.values()), 2), len(values))

    largest = max(strong_steps)
    step = max(
        (step for step in strong_steps if step >= largest / HARMONIC_RATIO),
        key=concentrations.__getitem__,
    )
    return QuantizationEstimate(round(step, 2), round(concentrations[step], 2), len(values))


def timestamp_resolution(events: list[KeyEvent]) -> float:
    times = [time for event in events for time in (event.down, event.up)]
    for resolution in RESOLUTIONS_MS:
        if all(
            abs(time / resolution - round(time / resolution)) < RESOLUTION_TOLERANCE
            for time in times
        ):
            return resolution

    return RESOLUTIONS_MS[-1]


def pair_decisions(events: list[KeyEvent], outlier_gap_ms: float) -> list[PairDecision]:
    return [
        PairDecision(
            first_index=index,
            pair_code=pair_code(first, second),
            label=pair_label(first, second),
            down_down_ms=second.down - first.down,
            skip_reason=skip_reason(first, second, outlier_gap_ms),
        )
        for index, (first, second) in enumerate(pairwise(events))
    ]


def skipped_pair_indices(events: list[KeyEvent], outlier_gap_ms: float) -> set[int]:
    return {
        decision.first_index
        for decision in pair_decisions(events, outlier_gap_ms)
        if decision.skip_reason is not None
    }


def skipped_event_indices(events: list[KeyEvent], outlier_gap_ms: float) -> set[int]:
    skipped_pairs = skipped_pair_indices(events, outlier_gap_ms)
    pair_count = len(events) - 1

    def pairs_of(index: int) -> set[int]:
        return {pair for pair in (index - 1, index) if 0 <= pair < pair_count}

    return {
        index
        for index in range(len(events))
        if pairs_of(index) and pairs_of(index) <= skipped_pairs
    }


KEY_ANOMALIES: dict[AnomalyKind, Callable[[KeyEvent], bool]] = {
    "zero_hold": lambda event: event.up == event.down,
    "modifier": is_modifier,
    "backspace": lambda event: event.code == "Backspace",
    "dead_or_unidentified": lambda event: event.key in ("Dead", "Unidentified"),
}


def find_anomalies(events: list[KeyEvent], outlier_gap_ms: float) -> list[Anomaly]:
    skipped_events = skipped_event_indices(events, outlier_gap_ms)
    anomalies = []
    for kind, matches in KEY_ANOMALIES.items():
        indices = [index for index, event in enumerate(events) if matches(event)]
        if indices:
            anomalies.append(Anomaly(kind, indices, set(indices) <= skipped_events))

    long_pauses = [
        index + 1
        for index, (first, second) in enumerate(pairwise(events))
        if is_long_pause(first, second, outlier_gap_ms)
    ]
    if long_pauses:
        skipped_pairs = skipped_pair_indices(events, outlier_gap_ms)
        anomalies.append(
            Anomaly(
                "long_pause",
                long_pauses,
                all(index - 1 in skipped_pairs for index in long_pauses),
            )
        )

    return anomalies
