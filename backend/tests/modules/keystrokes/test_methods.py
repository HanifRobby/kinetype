import pytest
from test_verifier import BASE_PAIRS, make_sample, shifted, varied_samples

from kinetype.modules.keystrokes.methods import (
    METHODS,
    a_measure,
    method_leave_one_out_scores,
    method_threshold,
    r_measure,
)
from kinetype.modules.keystrokes.verifier import (
    DEFAULT_VERIFIER_SETTINGS,
    build_profile,
    compute_threshold,
    score_attempt,
)

NEW_METHODS = ("scaled_manhattan", "gunetti_picardi")

SLOW_PAIRS = {pair_code: 2 * down_down for pair_code, down_down in BASE_PAIRS.items()}


def score_with(name: str, attempt) -> float | None:
    method = METHODS[name]
    profile = method.build(varied_samples(), DEFAULT_VERIFIER_SETTINGS)
    return method.score(attempt, profile, DEFAULT_VERIFIER_SETTINGS).score


@pytest.mark.parametrize("name", NEW_METHODS)
def test_identical_typing_scores_one(name: str) -> None:
    method = METHODS[name]
    profile = method.build(
        [make_sample(BASE_PAIRS, jitter) for jitter in (0, 5, 10)], DEFAULT_VERIFIER_SETTINGS
    )

    result = method.score(make_sample(BASE_PAIRS, 0), profile, DEFAULT_VERIFIER_SETTINGS)

    assert result.score == 1.0
    assert result.shared_pairs == 12
    assert len(result.pairs) == 12


REVERSED_SLOW_PAIRS = dict(zip(SLOW_PAIRS, reversed(list(SLOW_PAIRS.values())), strict=True))


@pytest.mark.parametrize("name", NEW_METHODS)
def test_very_different_typing_scores_low(name: str) -> None:
    assert score_with(name, make_sample(REVERSED_SLOW_PAIRS, 0)) < 0.4


def test_scaled_manhattan_scores_twice_as_slow_typing_low() -> None:
    assert score_with("scaled_manhattan", make_sample(SLOW_PAIRS, 0)) < 0.4


def test_gunetti_picardi_keeps_the_order_of_twice_as_slow_typing() -> None:
    assert score_with("gunetti_picardi", make_sample(SLOW_PAIRS, 0)) == 0.5


@pytest.mark.parametrize("name", NEW_METHODS)
def test_slightly_shifted_typing_scores_higher_than_slow_typing(name: str) -> None:
    near = score_with(name, make_sample(shifted(BASE_PAIRS, 4), 3))

    assert near > score_with(name, make_sample(SLOW_PAIRS, 0))


@pytest.mark.parametrize("name", NEW_METHODS)
def test_too_few_shared_pairs_gives_no_score(name: str) -> None:
    few_pairs = dict(list(BASE_PAIRS.items())[:9])

    result = METHODS[name].score(
        make_sample(few_pairs, 0),
        METHODS[name].build(varied_samples(), DEFAULT_VERIFIER_SETTINGS),
        DEFAULT_VERIFIER_SETTINGS,
    )

    assert result.score is None
    assert result.shared_pairs == 9


def test_scaled_manhattan_zero_spread_stays_finite() -> None:
    method = METHODS["scaled_manhattan"]
    profile = method.build([make_sample(BASE_PAIRS, 0)] * 3, DEFAULT_VERIFIER_SETTINGS)

    result = method.score(
        make_sample(shifted(BASE_PAIRS, 5), 0), profile, DEFAULT_VERIFIER_SETTINGS
    )

    assert result.score == round(1 / (1 + 2 / 3), 2)


def test_r_measure_of_a_reversed_order_is_one() -> None:
    first = {"a": 100.0, "b": 200.0, "c": 300.0, "d": 400.0}
    reversed_order = {"a": 400.0, "b": 300.0, "c": 200.0, "d": 100.0}

    assert r_measure(first, reversed_order) == 1.0


def test_r_measure_of_one_adjacent_swap_in_four() -> None:
    first = {"a": 100.0, "b": 200.0, "c": 300.0, "d": 400.0}
    swapped = {"a": 200.0, "b": 100.0, "c": 300.0, "d": 400.0}

    assert r_measure(first, swapped) == 0.25


def test_r_measure_ignores_unshared_pairs_and_needs_two() -> None:
    assert r_measure({"a": 1.0, "b": 2.0, "x": 9.0}, {"a": 5.0, "b": 6.0}) == 0.0
    assert r_measure({"a": 1.0}, {"a": 1.0, "b": 2.0}) is None


def test_a_measure_counts_pairs_within_the_ratio_tolerance() -> None:
    first = {"a": 100.0, "b": 100.0, "c": 0.0, "d": 0.0}
    second = {"a": 124.0, "b": 130.0, "c": 0.0, "d": 10.0}

    assert a_measure(first, second, 1.25) == 0.5
    assert a_measure(first, second, 1.5) == 0.25


def test_gunetti_picardi_skips_samples_sharing_under_two_pairs() -> None:
    method = METHODS["gunetti_picardi"]
    lonely = make_sample(dict(list(BASE_PAIRS.items())[:1]), 0)
    profile = method.build([make_sample(BASE_PAIRS, 0), lonely], DEFAULT_VERIFIER_SETTINGS)

    result = method.score(make_sample(BASE_PAIRS, 0), profile, DEFAULT_VERIFIER_SETTINGS)

    assert result.score == 1.0


def test_median_mad_method_matches_the_live_verifier() -> None:
    samples = varied_samples()
    attempt = make_sample(shifted(BASE_PAIRS, 9), 6)
    method = METHODS["median_mad"]

    result = method.score(
        attempt, method.build(samples, DEFAULT_VERIFIER_SETTINGS), DEFAULT_VERIFIER_SETTINGS
    )

    assert result.score == score_attempt(attempt, build_profile(samples)).score
    assert method_threshold(method, samples, DEFAULT_VERIFIER_SETTINGS) == compute_threshold(
        samples
    )


@pytest.mark.parametrize("name", NEW_METHODS)
def test_method_threshold_is_lowest_leave_one_out_score_minus_margin(name: str) -> None:
    samples = varied_samples()
    method = METHODS[name]

    scores = method_leave_one_out_scores(method, samples, DEFAULT_VERIFIER_SETTINGS)

    assert len(scores) == 5
    assert method_threshold(method, samples, DEFAULT_VERIFIER_SETTINGS) == round(
        min(scores) - 0.05, 2
    )
