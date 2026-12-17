from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from statistics import mean
from typing import Any, Literal

from kinetype.modules.keystrokes.features import DigraphTiming
from kinetype.modules.keystrokes.verifier import (
    Feature,
    Sample,
    VerifierSettings,
    build_profile,
    score_attempt,
    threshold_from,
)

MethodName = Literal["median_mad", "scaled_manhattan", "gunetti_picardi"]

METHOD_ORDER: tuple[MethodName, ...] = ("median_mad", "scaled_manhattan", "gunetti_picardi")

TIMING_FIELDS: dict[Feature, str] = {
    "down_down": "down_down",
    "up_down": "up_down",
    "hold": "hold_first",
}


@dataclass(frozen=True)
class PairDetail:
    pair_code: str
    label: str
    value: float


@dataclass(frozen=True)
class MethodScore:
    score: float | None
    shared_pairs: int
    pairs: list[PairDetail]


@dataclass(frozen=True)
class Method:
    build: Callable[[list[Sample], VerifierSettings], Any]
    score: Callable[[Sample, Any, VerifierSettings], MethodScore]


def timing_mean(timings: list[DigraphTiming], feature: Feature) -> float:
    return mean(getattr(timing, TIMING_FIELDS[feature]) for timing in timings)


def pair_label(attempt: Sample, pair_code: str) -> str:
    return attempt[pair_code][0].label


def build_median_mad(samples: list[Sample], settings: VerifierSettings) -> Any:
    return build_profile(samples)


def score_median_mad(attempt: Sample, profile: Any, settings: VerifierSettings) -> MethodScore:
    result = score_attempt(attempt, profile, settings)
    return MethodScore(
        score=result.score,
        shared_pairs=result.shared_pairs,
        pairs=[
            PairDetail(comparison.pair_code, comparison.label, comparison.distance)
            for comparison in result.comparisons
        ],
    )


def build_scaled_manhattan(
    samples: list[Sample], settings: VerifierSettings
) -> dict[str, dict[Feature, tuple[float, float]]]:
    timings_by_pair: dict[str, list[DigraphTiming]] = defaultdict(list)
    for sample in samples:
        for pair_code, timings in sample.items():
            timings_by_pair[pair_code].extend(timings)

    profile = {}
    for pair_code, timings in timings_by_pair.items():
        centers = {}
        for feature, field in TIMING_FIELDS.items():
            values = [getattr(timing, field) for timing in timings]
            center = mean(values)
            centers[feature] = (center, mean(abs(value - center) for value in values))
        profile[pair_code] = centers

    return profile


def score_scaled_manhattan(
    attempt: Sample,
    profile: dict[str, dict[Feature, tuple[float, float]]],
    settings: VerifierSettings,
) -> MethodScore:
    shared_codes = [pair_code for pair_code in attempt if pair_code in profile]
    if len(shared_codes) < settings.min_shared_pairs:
        return MethodScore(score=None, shared_pairs=len(shared_codes), pairs=[])

    distances = {
        pair_code: mean(
            abs(timing_mean(attempt[pair_code], feature) - center)
            / (deviation + settings.mad_epsilon_ms)
            for feature, (center, deviation) in profile[pair_code].items()
            if feature in settings.features
        )
        for pair_code in shared_codes
    }
    return MethodScore(
        score=round(1 / (1 + mean(distances.values())), 2),
        shared_pairs=len(shared_codes),
        pairs=details(attempt, distances),
    )


def r_measure(first: dict[str, float], second: dict[str, float]) -> float | None:
    shared = [pair_code for pair_code in first if pair_code in second]
    if len(shared) < 2:
        return None

    first_rank = rank_of(shared, first)
    second_rank = rank_of(shared, second)
    disorder = sum(abs(first_rank[pair_code] - second_rank[pair_code]) for pair_code in shared)
    return disorder / (len(shared) * len(shared) // 2)


def rank_of(shared: list[str], durations: dict[str, float]) -> dict[str, int]:
    ordered = sorted(shared, key=lambda pair_code: (durations[pair_code], pair_code))
    return {pair_code: index for index, pair_code in enumerate(ordered)}


def alike(first: float, second: float, tolerance: float) -> bool:
    return max(first, second) <= tolerance * min(first, second)


def a_measure(first: dict[str, float], second: dict[str, float], tolerance: float) -> float | None:
    shared = [pair_code for pair_code in first if pair_code in second]
    if len(shared) < 2:
        return None

    similar = sum(alike(first[code], second[code], tolerance) for code in shared)
    return 1 - similar / len(shared)


def durations_of(sample: Sample) -> dict[str, float]:
    return {pair_code: timing_mean(timings, "down_down") for pair_code, timings in sample.items()}


def build_gunetti_picardi(
    samples: list[Sample], settings: VerifierSettings
) -> list[dict[str, float]]:
    return [durations_of(sample) for sample in samples]


def score_gunetti_picardi(
    attempt: Sample, profile: list[dict[str, float]], settings: VerifierSettings
) -> MethodScore:
    shared_codes = [code for code in attempt if any(code in sample for sample in profile)]
    if len(shared_codes) < settings.min_shared_pairs:
        return MethodScore(score=None, shared_pairs=len(shared_codes), pairs=[])

    durations = durations_of(attempt)
    sample_distances = [
        (r_value + a_value) / 2
        for sample in profile
        if (r_value := r_measure(durations, sample)) is not None
        and (a_value := a_measure(durations, sample, settings.ratio_tolerance)) is not None
    ]
    if not sample_distances:
        return MethodScore(score=None, shared_pairs=len(shared_codes), pairs=[])

    off_shares = {
        code: mean(
            not alike(durations[code], sample[code], settings.ratio_tolerance)
            for sample in profile
            if code in sample
        )
        for code in shared_codes
    }
    return MethodScore(
        score=round(1 - mean(sample_distances), 2),
        shared_pairs=len(shared_codes),
        pairs=details(attempt, off_shares),
    )


def details(attempt: Sample, values: dict[str, float]) -> list[PairDetail]:
    return [
        PairDetail(pair_code, pair_label(attempt, pair_code), round(values[pair_code], 2))
        for pair_code in sorted(values, key=values.__getitem__, reverse=True)
    ]


METHODS: dict[MethodName, Method] = {
    "median_mad": Method(build_median_mad, score_median_mad),
    "scaled_manhattan": Method(build_scaled_manhattan, score_scaled_manhattan),
    "gunetti_picardi": Method(build_gunetti_picardi, score_gunetti_picardi),
}


def method_leave_one_out_scores(
    method: Method, samples: list[Sample], settings: VerifierSettings
) -> list[float | None]:
    return [
        method.score(
            sample, method.build(samples[:index] + samples[index + 1 :], settings), settings
        ).score
        for index, sample in enumerate(samples)
    ]


def method_threshold(method: Method, samples: list[Sample], settings: VerifierSettings) -> float:
    return threshold_from(method_leave_one_out_scores(method, samples, settings), settings)
