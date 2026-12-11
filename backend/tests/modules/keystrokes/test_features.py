from kinetype.modules.keystrokes.events import KeyEvent
from kinetype.modules.keystrokes.features import DigraphTiming, extract_digraphs


def key(code: str, key_char: str, down: float, up: float) -> KeyEvent:
    return KeyEvent(code=code, key=key_char, down=down, up=up)


def test_extract_digraphs_computes_down_down_up_down_and_hold() -> None:
    events = [key("KeyT", "t", 0, 90), key("KeyH", "h", 120, 200)]

    timing = extract_digraphs(events, outlier_gap_ms=1500)["KeyT>KeyH"][0]

    assert (timing.down_down, timing.up_down, timing.hold_first, timing.label) == (
        120,
        30,
        90,
        "t→h",
    )


def test_extract_digraphs_groups_repeated_pairs() -> None:
    events = [
        key("KeyT", "t", 0, 90),
        key("KeyH", "h", 120, 200),
        key("KeyT", "t", 300, 380),
        key("KeyH", "h", 400, 470),
    ]

    digraphs = extract_digraphs(events, outlier_gap_ms=1500)

    assert digraphs["KeyT>KeyH"] == [
        DigraphTiming("KeyT>KeyH", "t→h", 120, 30, 90),
        DigraphTiming("KeyT>KeyH", "t→h", 100, 20, 80),
    ]
    assert len(digraphs["KeyH>KeyT"]) == 1


def test_extract_digraphs_shows_space_as_visible_symbol() -> None:
    events = [key("KeyA", "A", 0, 80), key("Space", " ", 100, 160)]

    assert extract_digraphs(events, outlier_gap_ms=1500)["KeyA>Space"][0].label == "a→␣"


def test_extract_digraphs_skips_backspace_and_long_pauses() -> None:
    events = [
        key("KeyA", "a", 0, 80),
        key("Backspace", "Backspace", 100, 160),
        key("KeyB", "b", 200, 260),
        key("KeyC", "c", 1800, 1860),
        key("KeyD", "d", 1900, 1960),
    ]

    digraphs = extract_digraphs(events, outlier_gap_ms=1500)

    assert set(digraphs) == {"KeyC>KeyD"}


def test_extract_digraphs_keeps_pause_equal_to_outlier_gap() -> None:
    events = [key("KeyA", "a", 0, 80), key("KeyB", "b", 1500, 1560)]

    assert "KeyA>KeyB" in extract_digraphs(events, outlier_gap_ms=1500)


def test_extract_digraphs_skips_modifier_pairs() -> None:
    events = [
        key("ShiftLeft", "Shift", 0, 300),
        key("KeyA", "A", 100, 180),
        key("ControlRight", "Control", 200, 260),
        key("AltLeft", "Alt", 300, 360),
        key("MetaLeft", "Meta", 400, 460),
        key("CapsLock", "CapsLock", 500, 560),
        key("KeyB", "b", 600, 660),
    ]

    assert extract_digraphs(events, outlier_gap_ms=1500) == {}


def test_extract_digraphs_is_empty_for_fewer_than_two_events() -> None:
    assert extract_digraphs([], outlier_gap_ms=1500) == {}
    assert extract_digraphs([key("KeyA", "a", 0, 80)], outlier_gap_ms=1500) == {}
