from kinetype.modules.keystrokes.features import DigraphTiming
from kinetype.modules.keystrokes.verifier import (
    ADAPTIVE_WINDOW_SIZE,
    DEFAULT_VERIFIER_SETTINGS,
    VerifierSettings,
    build_profile,
    compute_threshold,
    leave_one_out_scores,
    profile_window,
    score_attempt,
)

HOLD_MS = 80.0
BASE_PAIRS = {
    f"Key{chr(65 + index)}>Key{chr(66 + index)}": 120.0 + 10 * index for index in range(12)
}


def make_sample(pairs: dict[str, float], jitter: float) -> dict[str, list[DigraphTiming]]:
    return {
        pair_code: [
            DigraphTiming(
                pair_code=pair_code,
                label=pair_code.replace("Key", "").replace(">", "→").lower(),
                down_down=down_down + offset,
                up_down=down_down + offset - HOLD_MS,
                hold_first=HOLD_MS,
            )
            for offset in (-jitter, 0.0, jitter)
        ]
        for pair_code, down_down in pairs.items()
    }


def shifted(pairs: dict[str, float], shift_ms: float) -> dict[str, float]:
    return {pair_code: down_down + shift_ms for pair_code, down_down in pairs.items()}


def test_attempt_identical_to_profile_scores_one() -> None:
    profile = build_profile([make_sample(BASE_PAIRS, jitter) for jitter in (0, 5, 10, 15, 20)])

    result = score_attempt(make_sample(BASE_PAIRS, 0), profile)

    assert result.score == 1.0
    assert result.shared_pairs == 12
    assert result.pairs_within_range == result.shared_pairs
    assert result.pace_ratio == 1.0


def test_attempt_twice_as_slow_scores_low_and_pace_ratio_is_two() -> None:
    profile = build_profile([make_sample(BASE_PAIRS, jitter) for jitter in (0, 5, 10, 15, 20)])
    slow_pairs = {pair_code: 2 * down_down for pair_code, down_down in BASE_PAIRS.items()}

    result = score_attempt(make_sample(slow_pairs, 0), profile)

    assert result.score is not None
    assert result.score < 0.4
    assert result.pace_ratio == 2.0
    assert [comparison.distance for comparison in result.comparisons] == sorted(
        (comparison.distance for comparison in result.comparisons), reverse=True
    )


def test_fewer_than_ten_shared_pairs_gives_no_score() -> None:
    profile = build_profile([make_sample(BASE_PAIRS, 0)])
    few_pairs = dict(list(BASE_PAIRS.items())[:9])

    result = score_attempt(make_sample(few_pairs, 0), profile)

    assert result.score is None
    assert result.shared_pairs == 9


def test_zero_spread_does_not_divide_by_zero() -> None:
    profile = build_profile([make_sample(BASE_PAIRS, 0) for _ in range(4)])

    result = score_attempt(make_sample(shifted(BASE_PAIRS, 1), 0), profile)

    assert profile["KeyA>KeyB"].mad_down_down == 0
    assert result.score == 0.96


def test_threshold_is_lowest_leave_one_out_score_minus_margin() -> None:
    samples = [make_sample(BASE_PAIRS, 0) for _ in range(4)]
    samples.append(make_sample(shifted(BASE_PAIRS, 15), 0))

    assert compute_threshold(samples) == 0.28


def test_threshold_falls_back_when_samples_share_too_few_pairs() -> None:
    few_pairs = dict(list(BASE_PAIRS.items())[:5])
    samples = [make_sample(few_pairs, 0) for _ in range(5)]

    assert compute_threshold(samples) == 0.6


def test_zero_usual_pace_does_not_divide_by_zero() -> None:
    pairs = {**BASE_PAIRS, "KeyA>KeyB": 0.0}
    profile = build_profile([make_sample(pairs, 0) for _ in range(4)])

    result = score_attempt(make_sample(pairs, 0), profile)

    assert profile["KeyA>KeyB"].median_down_down == 0
    assert result.pace_ratio == 1.0


def varied_samples() -> list[dict[str, list[DigraphTiming]]]:
    return [
        make_sample(shifted(BASE_PAIRS, shift), jitter)
        for shift, jitter in ((0, 4), (6, 9), (-5, 2), (11, 7), (3, 13))
    ]


def test_default_settings_keep_todays_values_and_scores() -> None:
    samples = varied_samples()
    profile = build_profile(samples)

    assert (
        VerifierSettings(
            enrollment_samples=5,
            min_shared_pairs=10,
            distance_clip=3.0,
            mad_epsilon_ms=5.0,
            threshold_margin=0.05,
            fallback_threshold=0.6,
            outlier_gap_ms=1500,
            features=frozenset({"down_down", "up_down", "hold"}),
        )
        == DEFAULT_VERIFIER_SETTINGS
    )
    assert compute_threshold(samples) == 0.67
    assert score_attempt(make_sample(shifted(BASE_PAIRS, 9), 6), profile).score == 0.89
    assert score_attempt(make_sample(shifted(BASE_PAIRS, 40), 6), profile).score == 0.33


def test_hold_only_ignores_a_rhythm_shift() -> None:
    profile = build_profile(varied_samples())
    hold_only = VerifierSettings(features=frozenset({"hold"}))

    result = score_attempt(make_sample(shifted(BASE_PAIRS, 40), 6), profile, hold_only)

    assert result.score == 1.0


def test_threshold_uses_lowest_leave_one_out_score() -> None:
    samples = varied_samples()

    scores = leave_one_out_scores(samples)

    assert len(scores) == 5
    assert compute_threshold(samples) == round(min(scores) - 0.05, 2)


def test_profile_window_keeps_enrollment_and_the_most_recent_learned_samples() -> None:
    enrollment = [make_sample(shifted(BASE_PAIRS, index), 0) for index in range(5)]
    learned = [make_sample(shifted(BASE_PAIRS, 10 + index), 0) for index in range(15)]

    window = profile_window(enrollment, learned)

    assert ADAPTIVE_WINDOW_SIZE == 15
    assert len(window) == ADAPTIVE_WINDOW_SIZE
    assert window == enrollment + learned[5:]


def test_profile_window_drops_the_oldest_learned_samples_first() -> None:
    enrollment = [make_sample(shifted(BASE_PAIRS, index), 0) for index in range(5)]
    learned = [make_sample(shifted(BASE_PAIRS, 10 + index), 0) for index in range(12)]

    window = profile_window(enrollment, learned)

    assert len(window) == ADAPTIVE_WINDOW_SIZE
    assert window[:5] == enrollment
    assert window[5:] == learned[2:]
