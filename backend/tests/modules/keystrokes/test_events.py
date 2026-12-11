import pytest
from pydantic import ValidationError

from kinetype.modules.keystrokes.events import InvalidEventsError, KeyEvent, validate_events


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
