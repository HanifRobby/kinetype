from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from statistics import mean, median
from typing import Literal

from kinetype.modules.keystrokes.features import DigraphTiming

Sample = dict[str, list[DigraphTiming]]

Feature = Literal["down_down", "up_down", "hold"]

FEATURE_ORDER: tuple[Feature, ...] = ("down_down", "up_down", "hold")

ALL_FEATURES: frozenset[Feature] = frozenset(FEATURE_ORDER)

ADAPTIVE_WINDOW_SIZE = 15


@dataclass(frozen=True)
class VerifierSettings:
    enrollment_samples: int = 5
    min_shared_pairs: int = 10
    distance_clip: float = 3.0
    mad_epsilon_ms: float = 5.0
    threshold_margin: float = 0.05
    fallback_threshold: float = 0.6
    outlier_gap_ms: float = 1500
    ratio_tolerance: float = 1.25
    features: frozenset[Feature] = ALL_FEATURES


DEFAULT_VERIFIER_SETTINGS = VerifierSettings()


@dataclass(frozen=True)
class PairProfile:
    label: str
    median_down_down: float
    mad_down_down: float
    median_up_down: float
    mad_up_down: float
    median_hold: float
    mad_hold: float


Profile = dict[str, PairProfile]


@dataclass(frozen=True)
class PairComparison:
    pair_code: str
    label: str
    you_ms: float
    usual_ms: float
    spread_ms: float
    distance: float


@dataclass(frozen=True)
class ScoreResult:
    score: float | None
    shared_pairs: int
    pairs_within_range: int
    pace_ratio: float | None
    comparisons: list[PairComparison]


def median_and_mad(values: list[float]) -> tuple[float, float]:
    center = median(values)
    return center, median(abs(value - center) for value in values)


def group_timings(samples: list[Sample]) -> dict[str, list[DigraphTiming]]:
    timings_by_pair: dict[str, list[DigraphTiming]] = defaultdict(list)
    for sample in samples:
        for pair_code, timings in sample.items():
            timings_by_pair[pair_code].extend(timings)

    return timings_by_pair


def build_profile(samples: list[Sample]) -> Profile:
    profile: Profile = {}
    for pair_code, timings in group_timings(samples).items():
        median_down_down, mad_down_down = median_and_mad([timing.down_down for timing in timings])
        median_up_down, mad_up_down = median_and_mad([timing.up_down for timing in timings])
        median_hold, mad_hold = median_and_mad([timing.hold_first for timing in timings])
        profile[pair_code] = PairProfile(
            label=timings[0].label,
            median_down_down=median_down_down,
            mad_down_down=mad_down_down,
            median_up_down=median_up_down,
            mad_up_down=mad_up_down,
            median_hold=median_hold,
            mad_hold=mad_hold,
        )

    return profile


def pair_distance(
    timings: list[DigraphTiming], pair_profile: PairProfile, settings: VerifierSettings
) -> float:
    features = {
        "down_down": (
            mean(timing.down_down for timing in timings),
            pair_profile.median_down_down,
            pair_profile.mad_down_down,
        ),
        "up_down": (
            mean(timing.up_down for timing in timings),
            pair_profile.median_up_down,
            pair_profile.mad_up_down,
        ),
        "hold": (
            mean(timing.hold_first for timing in timings),
            pair_profile.median_hold,
            pair_profile.mad_hold,
        ),
    }
    return mean(
        min(abs(value - center) / (mad + settings.mad_epsilon_ms), settings.distance_clip)
        for feature, (value, center, mad) in features.items()
        if feature in settings.features
    )


def score_attempt(
    attempt: Sample, profile: Profile, settings: VerifierSettings = DEFAULT_VERIFIER_SETTINGS
) -> ScoreResult:
    shared_codes = [pair_code for pair_code in attempt if pair_code in profile]
    if len(shared_codes) < settings.min_shared_pairs:
        return ScoreResult(
            score=None,
            shared_pairs=len(shared_codes),
            pairs_within_range=0,
            pace_ratio=None,
            comparisons=[],
        )

    distances = {
        pair_code: pair_distance(attempt[pair_code], profile[pair_code], settings)
        for pair_code in shared_codes
    }
    you_ms = {
        pair_code: mean(timing.down_down for timing in attempt[pair_code])
        for pair_code in shared_codes
    }

    comparisons = [
        PairComparison(
            pair_code=pair_code,
            label=profile[pair_code].label,
            you_ms=round(you_ms[pair_code], 1),
            usual_ms=round(profile[pair_code].median_down_down, 1),
            spread_ms=round(profile[pair_code].mad_down_down, 1),
            distance=round(distances[pair_code], 2),
        )
        for pair_code in sorted(shared_codes, key=distances.__getitem__, reverse=True)
    ]

    return ScoreResult(
        score=round(1 - mean(distances.values()) / settings.distance_clip, 2),
        shared_pairs=len(shared_codes),
        pairs_within_range=sum(distance <= 1 for distance in distances.values()),
        pace_ratio=round(
            median(
                you_ms[code] / max(profile[code].median_down_down, settings.mad_epsilon_ms)
                for code in shared_codes
            ),
            2,
        ),
        comparisons=comparisons,
    )


def leave_one_out(
    samples: list[Sample], score_left_out: Callable[[Sample, list[Sample]], float | None]
) -> list[float | None]:
    return [
        score_left_out(sample, samples[:index] + samples[index + 1 :])
        for index, sample in enumerate(samples)
    ]


def leave_one_out_scores(
    samples: list[Sample], settings: VerifierSettings = DEFAULT_VERIFIER_SETTINGS
) -> list[float | None]:
    return leave_one_out(
        samples, lambda sample, others: score_attempt(sample, build_profile(others), settings).score
    )


def threshold_from(scores: list[float | None], settings: VerifierSettings) -> float:
    usable_scores = [score for score in scores if score is not None]
    if len(usable_scores) < 2:
        return settings.fallback_threshold

    return max(0.0, round(min(usable_scores) - settings.threshold_margin, 2))


def compute_threshold(
    samples: list[Sample], settings: VerifierSettings = DEFAULT_VERIFIER_SETTINGS
) -> float:
    return threshold_from(leave_one_out_scores(samples, settings), settings)


def profile_window[T](
    enrollment: list[T],
    learned: list[T],
    window_size: int = ADAPTIVE_WINDOW_SIZE,
) -> list[T]:
    room = max(window_size - len(enrollment), 0)
    return [*enrollment, *learned[max(len(learned) - room, 0) :]]


def learning_scores(
    enrollment: list[Sample],
    learned: list[Sample],
    settings: VerifierSettings = DEFAULT_VERIFIER_SETTINGS,
    enrollment_scores: list[float | None] | None = None,
) -> list[float | None]:
    return max(
        leave_one_out_scores(profile_window(enrollment, learned), settings),
        enrollment_scores or leave_one_out_scores(enrollment, settings),
        key=lambda scores: threshold_from(scores, settings),
    )
