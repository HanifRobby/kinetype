import pytest
from pydantic import ValidationError
from typing_factory import key_code, typed_events_for

from kinetype.modules.keystrokes.events import (
    InvalidEventsError,
    KeyEvent,
    validate_events,
    validate_keys_for_text,
    validate_scored_pairs,
)
from kinetype.modules.keystrokes.features import extract_digraphs
from kinetype.modules.keystrokes.layouts import (
    AZERTY,
    COLEMAK,
    DVORAK,
    PHYSICAL_KEYS,
    QWERTY,
    QWERTZ,
)


def key(code: str, key_char: str, down: float, up: float) -> KeyEvent:
    return KeyEvent(code=code, key=key_char, down=down, up=up)


def typed_events(text: str) -> list[KeyEvent]:
    return [key("KeyA", char, index * 100, index * 100 + 50) for index, char in enumerate(text)]


def test_validate_events_accepts_valid_events() -> None:
    validate_events(typed_events("abc"), typed_text="abc", sentence="abc")


def test_validate_events_accepts_equal_down_times() -> None:
    events = [key("KeyA", "a", 0, 50), key("KeyB", "b", 0, 60)]

    validate_events(events, typed_text="ab", sentence="ab")


def test_validate_events_rejects_decreasing_down() -> None:
    events = [key("KeyA", "a", 100, 150), key("KeyB", "b", 50, 200)]

    with pytest.raises(InvalidEventsError) as error:
        validate_events(events, typed_text="ab", sentence="ab")

    assert error.value.reason


def test_validate_events_rejects_up_before_down() -> None:
    events = [key("KeyA", "a", 0, 50), key("KeyB", "b", 100, 90)]

    with pytest.raises(InvalidEventsError):
        validate_events(events, typed_text="ab", sentence="ab")


def test_validate_events_rejects_too_few_events_for_text() -> None:
    with pytest.raises(InvalidEventsError):
        validate_events(typed_events("ab"), typed_text="abc", sentence="abc")


def test_validate_events_rejects_empty_events_for_text() -> None:
    with pytest.raises(InvalidEventsError):
        validate_events([], typed_text="a", sentence="a")


def test_validate_events_rejects_too_many_events_for_sentence() -> None:
    sentence = "ab"
    limit = 3 * len(sentence) + 20

    validate_events(typed_events("x" * limit), typed_text=sentence, sentence=sentence)
    with pytest.raises(InvalidEventsError):
        validate_events(typed_events("x" * (limit + 1)), typed_text=sentence, sentence=sentence)


def test_validate_events_rejects_duration_of_five_minutes_or_more() -> None:
    events = [key("KeyA", "a", 0, 300_000), key("KeyB", "b", 100, 200)]

    with pytest.raises(InvalidEventsError):
        validate_events(events, typed_text="ab", sentence="ab")


def test_validate_events_accepts_duration_under_five_minutes() -> None:
    events = [key("KeyA", "a", 0, 299_999), key("KeyB", "b", 100, 200)]

    validate_events(events, typed_text="ab", sentence="ab")


@pytest.mark.parametrize("bad_time", [float("nan"), float("inf"), float("-inf")])
def test_key_event_rejects_non_finite_times(bad_time: float) -> None:
    with pytest.raises(ValidationError):
        key("KeyA", "a", bad_time, 50)
    with pytest.raises(ValidationError):
        key("KeyA", "a", 0, bad_time)


def test_key_event_rejects_non_finite_times_from_json() -> None:
    with pytest.raises(ValidationError):
        KeyEvent.model_validate_json('{"code": "KeyA", "key": "a", "down": NaN, "up": 50}')


def test_key_event_rejects_negative_times() -> None:
    with pytest.raises(ValidationError):
        key("KeyA", "a", -1, 50)
    with pytest.raises(ValidationError):
        key("KeyA", "a", 0, -1)


def pressed(*keys: str) -> list[KeyEvent]:
    return [
        key("KeyA", key_char, index * 100, index * 100 + 50) for index, key_char in enumerate(keys)
    ]


def test_keys_for_text_accept_matching_keys() -> None:
    validate_keys_for_text(pressed("a", " ", "b", "."), "a b.", 0)


def test_keys_for_text_ignore_case_from_shift_and_caps_lock() -> None:
    validate_keys_for_text(pressed("Shift", "A", "CapsLock", "B", "CapsLock", "c"), "abC", 0)


def test_keys_for_text_accept_corrections_and_caret_moves() -> None:
    keys = pressed(
        "a", "x", "Backspace", "b", "ArrowLeft", "Delete", "Control", "Backspace", "ArrowRight", "c"
    )

    validate_keys_for_text(keys, "abc", 0)


def test_keys_for_text_accept_any_order() -> None:
    validate_keys_for_text(pressed("b", "ArrowLeft", "a"), "ab", 0)


@pytest.mark.parametrize("composing_key", ["Dead", "Process", "Unidentified"])
def test_keys_for_text_let_a_composing_key_stand_for_one_character(composing_key: str) -> None:
    validate_keys_for_text(pressed(composing_key, "b"), "ab", 0)

    with pytest.raises(InvalidEventsError):
        validate_keys_for_text(pressed(composing_key, "c"), "abc", 0)


def test_keys_for_text_refuse_a_character_without_a_key() -> None:
    with pytest.raises(InvalidEventsError) as error:
        validate_keys_for_text(pressed("a", "b", "x"), "abc", 0)

    assert error.value.reason == "The key presses do not match the typed text."


def test_keys_for_text_refuse_a_key_used_twice() -> None:
    with pytest.raises(InvalidEventsError):
        validate_keys_for_text(pressed("a", "b"), "aab", 0)


def test_keys_for_text_allow_a_few_characters_without_a_key() -> None:
    validate_keys_for_text(pressed("a", "b"), "abcd", 2)

    with pytest.raises(InvalidEventsError):
        validate_keys_for_text(pressed("a", "b"), "abcde", 2)


def test_key_event_rejects_long_code_or_key() -> None:
    key("NumpadParenRight", "AudioVolumeDown", 0, 50)

    with pytest.raises(ValidationError):
        key("K" * 33, "a", 0, 50)
    with pytest.raises(ValidationError):
        key("KeyA", "a" * 33, 0, 50)


SENTENCE = "the quiet river turns north, and small boats wait near the old stone bridge."
OTHER_SENTENCE = "my cousin plays five long games of chess, but her uncle always wins them."


def events_for(text: str) -> list[KeyEvent]:
    return [KeyEvent.model_validate(event) for event in typed_events_for(text, 150, 1)]


def check_scored_pairs(events: list[KeyEvent], typed_text: str) -> None:
    validate_scored_pairs(events, typed_text, 7, extract_digraphs(events, 1500).keys())


@pytest.mark.parametrize("characters", [QWERTY, QWERTZ, AZERTY, DVORAK, COLEMAK])
def test_scored_pairs_accept_an_input_method_on_a_known_layout(characters: str) -> None:
    codes = dict(zip(characters, PHYSICAL_KEYS, strict=True))
    events = [
        event.model_copy(update={"code": codes[event.key], "key": "Process"})
        for event in events_for(SENTENCE)
    ]

    check_scored_pairs(events, SENTENCE)


def test_scored_pairs_accept_any_layout_that_names_its_keys() -> None:
    codes = dict(zip(sorted(set(SENTENCE)), PHYSICAL_KEYS, strict=False))
    events = [event.model_copy(update={"code": codes[event.key]}) for event in events_for(SENTENCE)]

    check_scored_pairs(events, SENTENCE)


def test_scored_pairs_accept_words_typed_out_of_order() -> None:
    words = SENTENCE.split(" ")
    typed_order = " ".join([*words[7:], *words[:7]])

    check_scored_pairs(events_for(typed_order), SENTENCE)


def test_scored_pairs_refuse_another_sentence_with_the_missing_keys_added() -> None:
    events = events_for(OTHER_SENTENCE)
    last_down = events[-1].down
    added = [
        key(key_code(character), character, last_down + 1600 * index, last_down + 1600 * index + 50)
        for index, character in enumerate(SENTENCE, start=1)
    ]

    with pytest.raises(InvalidEventsError) as error:
        check_scored_pairs([*events, *added], SENTENCE)

    assert error.value.reason == "The key presses do not match the typed text."


def test_scored_pairs_refuse_unknown_physical_keys_that_only_compose() -> None:
    events = [
        event.model_copy(update={"code": f"Extra{index}", "key": "Process"})
        for index, event in enumerate(events_for(SENTENCE))
    ]

    with pytest.raises(InvalidEventsError):
        check_scored_pairs(events, SENTENCE)
