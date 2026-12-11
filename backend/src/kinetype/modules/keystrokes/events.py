from itertools import pairwise

from pydantic import BaseModel

MAX_DURATION_MS = 300_000


class KeyEvent(BaseModel):
    code: str
    key: str
    down: float
    up: float


class InvalidEventsError(Exception):
    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


def validate_events(events: list[KeyEvent], typed_text: str, sentence: str) -> None:
    if any(later.down < earlier.down for earlier, later in pairwise(events)):
        raise InvalidEventsError("Key down times must not decrease.")

    if any(event.up < event.down for event in events):
        raise InvalidEventsError("Key up time must not be before key down time.")

    max_events = 3 * len(sentence) + 20
    if not len(typed_text) <= len(events) <= max_events:
        raise InvalidEventsError(f"Event count must be between {len(typed_text)} and {max_events}.")

    if events and max(event.up for event in events) >= MAX_DURATION_MS:
        raise InvalidEventsError("Typing must take less than 300000 ms.")
