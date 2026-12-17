import random

import pytest

from kinetype.modules.keystrokes.analysis import (
    Anomaly,
    HistogramBin,
    Overlap,
    PairDecision,
    estimate_quantization,
    find_anomalies,
    find_overlaps,
    hold_times,
    interval_histogram,
    pair_decisions,
    skipped_event_indices,
    timestamp_resolution,
)
from kinetype.modules.keystrokes.events import KeyEvent


def key(code: str, key_char: str, down: float, up: float) -> KeyEvent:
    return KeyEvent(code=code, key=key_char, down=down, up=up)


def test_hold_times_are_up_minus_down() -> None:
    events = [key("KeyA", "a", 0, 80), key("KeyB", "b", 100, 100)]

    assert hold_times(events) == [80, 0]


def test_overlap_when_next_key_goes_down_before_previous_key_goes_up() -> None:
    events = [
        key("KeyT", "t", 0, 120),
        key("KeyH", "h", 100, 180),
        key("KeyE", "e", 200, 260),
        key("Space", " ", 240, 250),
    ]

    assert find_overlaps(events) == [Overlap(0, 1, 20), Overlap(2, 3, 10)]


def test_no_overlap_when_keys_touch() -> None:
    assert find_overlaps([key("KeyA", "a", 0, 100), key("KeyB", "b", 100, 150)]) == []


def test_interval_histogram_counts_values_in_bins() -> None:
    assert interval_histogram([0.4, 7.9, 8.0, 8.2, 16.5, -3.5], bin_ms=1) == [
        HistogramBin(-4, 1),
        HistogramBin(0, 1),
        HistogramBin(7, 1),
        HistogramBin(8, 2),
        HistogramBin(16, 1),
    ]


def test_interval_histogram_of_nothing_is_empty() -> None:
    assert interval_histogram([], bin_ms=1) == []


def test_quantization_finds_polling_interval_with_jitter() -> None:
    rng = random.Random(4)
    intervals = [8 * rng.randint(5, 40) + rng.gauss(0, 0.3) for _ in range(120)]

    estimate = estimate_quantization(intervals)

    assert estimate is not None
    assert estimate.step_ms == pytest.approx(8, abs=0.1)
    assert estimate.concentration > 0.9
    assert estimate.interval_count == 120


def test_quantization_finds_sixty_hz_frame_timing() -> None:
    rng = random.Random(8)
    frame_ms = 1000 / 60
    intervals = [frame_ms * rng.randint(3, 20) + rng.gauss(0, 0.2) for _ in range(120)]

    estimate = estimate_quantization(intervals)

    assert estimate is not None
    assert estimate.step_ms == pytest.approx(16.67, abs=0.05)


def test_quantization_step_is_one_for_whole_millisecond_timers() -> None:
    rng = random.Random(5)
    intervals = [float(rng.randint(40, 300)) for _ in range(120)]

    estimate = estimate_quantization(intervals)

    assert estimate is not None
    assert estimate.step_ms == 1


@pytest.mark.parametrize("seed", range(5))
def test_quantization_reports_no_step_for_random_intervals(seed: int) -> None:
    rng = random.Random(seed)
    intervals = [rng.uniform(40, 300) for _ in range(120)]

    estimate = estimate_quantization(intervals)

    assert estimate is not None
    assert estimate.step_ms is None
    assert estimate.interval_count == 120


def test_quantization_says_nothing_with_too_few_intervals() -> None:
    assert estimate_quantization([8, 16, 24]) is None


def test_quantization_ignores_zero_intervals() -> None:
    rng = random.Random(7)
    intervals = [0.0] * 50 + [round(rng.uniform(40, 300), 3) for _ in range(120)]

    estimate = estimate_quantization(intervals)

    assert estimate is not None
    assert estimate.step_ms is None
    assert estimate.interval_count == 120


def test_timestamp_resolution_is_one_ms_for_whole_numbers() -> None:
    assert timestamp_resolution([key("KeyA", "a", 0, 80), key("KeyB", "b", 112, 190)]) == 1


def test_timestamp_resolution_sees_fractional_milliseconds() -> None:
    events = [key("KeyA", "a", 0, 80.5), key("KeyB", "b", 112.39999999, 190.1)]

    assert timestamp_resolution(events) == 0.1


def test_timestamp_resolution_has_a_finest_value() -> None:
    assert timestamp_resolution([key("KeyA", "a", 0, 80.123456)]) == 0.001


def test_pair_decisions_follow_the_verifier_rules() -> None:
    events = [
        key("KeyA", "a", 0, 80),
        key("Backspace", "Backspace", 100, 160),
        key("ShiftLeft", "Shift", 200, 400),
        key("KeyB", "B", 300, 360),
        key("KeyC", "c", 400, 460),
        key("KeyD", "d", 2000, 2060),
    ]

    assert pair_decisions(events, outlier_gap_ms=1500) == [
        PairDecision(0, "KeyA>Backspace", "a→backspace", 100, "excluded_key"),
        PairDecision(1, "Backspace>ShiftLeft", "backspace→shift", 100, "excluded_key"),
        PairDecision(2, "ShiftLeft>KeyB", "shift→b", 100, "excluded_key"),
        PairDecision(3, "KeyB>KeyC", "b→c", 100, None),
        PairDecision(4, "KeyC>KeyD", "c→d", 1600, "long_pause"),
    ]


def test_find_anomalies_lists_each_kind_with_event_indices() -> None:
    events = [
        key("ShiftLeft", "Shift", 0, 300),
        key("KeyA", "A", 100, 100),
        key("KeyA", "a", 200, 260),
        key("Backspace", "Backspace", 300, 360),
        key("Quote", "Dead", 400, 460),
        key("KeyE", "Unidentified", 500, 560),
        key("CapsLock", "CapsLock", 600, 660),
        key("KeyB", "b", 2200, 2260),
    ]

    assert find_anomalies(events, outlier_gap_ms=1500) == [
        Anomaly("zero_hold", [1], verifier_skips=False),
        Anomaly("modifier", [0, 6], verifier_skips=True),
        Anomaly("backspace", [3], verifier_skips=True),
        Anomaly("dead_or_unidentified", [4, 5], verifier_skips=False),
        Anomaly("long_pause", [7], verifier_skips=True),
    ]


def test_find_anomalies_is_empty_for_clean_typing() -> None:
    events = [key("KeyA", "a", 0, 80), key("KeyB", "b", 100, 160)]

    assert find_anomalies(events, outlier_gap_ms=1500) == []


def test_press_without_key_up_is_not_an_overlap() -> None:
    assert find_overlaps([key("KeyA", "a", 0, 100), key("KeyB", "b", 50, 50)]) == []


def test_keys_in_no_used_pair_are_skipped() -> None:
    events = [
        key("KeyA", "a", 0, 80),
        key("ShiftLeft", "Shift", 100, 160),
        key("KeyB", "B", 200, 260),
        key("KeyC", "c", 300, 360),
    ]

    assert skipped_event_indices(events, outlier_gap_ms=1500) == {0, 1}


def test_anomaly_is_skipped_only_when_the_verifier_skips_all_its_pairs() -> None:
    events = [
        key("ShiftLeft", "Shift", 0, 60),
        key("Quote", "Dead", 100, 160),
        key("ShiftRight", "Shift", 200, 260),
    ]

    assert find_anomalies(events, outlier_gap_ms=1500) == [
        Anomaly("modifier", [0, 2], verifier_skips=True),
        Anomaly("dead_or_unidentified", [1], verifier_skips=True),
    ]


def test_long_pause_next_to_a_modifier_is_still_a_long_pause() -> None:
    events = [key("ShiftLeft", "Shift", 0, 60), key("KeyA", "A", 2000, 2060)]

    assert Anomaly("long_pause", [1], verifier_skips=True) in find_anomalies(
        events, outlier_gap_ms=1500
    )


def test_quantization_finds_the_windows_system_timer() -> None:
    rng = random.Random(9)
    tick_ms = 1000 / 64
    intervals = [tick_ms * rng.randint(3, 20) + rng.gauss(0, 0.2) for _ in range(120)]

    estimate = estimate_quantization(intervals)

    assert estimate is not None
    assert estimate.step_ms == pytest.approx(15.625, abs=0.01)
