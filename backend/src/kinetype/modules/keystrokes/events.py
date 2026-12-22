from collections import Counter, defaultdict
from collections.abc import Collection
from itertools import pairwise

from pydantic import BaseModel, ConfigDict, Field

from kinetype.modules.keystrokes.layouts import LAYOUTS

MAX_DURATION_MS = 300_000
MAX_KEY_NAME_LENGTH = 32
COMPOSING_KEYS = {"Dead", "Process", "Unidentified"}
MIN_PAIRS_IN_TEXT = 0.65
KEYS_DO_NOT_MATCH = "The key presses do not match the typed text."


class KeyEvent(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    code: str = Field(max_length=MAX_KEY_NAME_LENGTH)
    key: str = Field(max_length=MAX_KEY_NAME_LENGTH)
    down: float = Field(ge=0)
    up: float = Field(ge=0)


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
        raise InvalidEventsError(f"Typing must take less than {MAX_DURATION_MS} ms.")


def validate_keys_for_text(events: list[KeyEvent], typed_text: str, allowed_missing: int) -> None:
    pressed = Counter(event.key.casefold() for event in events)
    missing = Counter(typed_text.casefold()) - pressed
    composing = sum(pressed[key.casefold()] for key in COMPOSING_KEYS)
    if missing.total() > composing + allowed_missing:
        raise InvalidEventsError(KEYS_DO_NOT_MATCH)


def characters_by_code(events: list[KeyEvent]) -> dict[str, str]:
    characters: dict[str, Counter[str]] = defaultdict(Counter)
    for event in events:
        if len(event.key) == 1:
            characters[event.code][event.key.casefold()] += 1

    return {code: counts.most_common(1)[0][0] for code, counts in characters.items()}


def validate_scored_pairs(
    events: list[KeyEvent], typed_text: str, allowed_missing: int, pair_codes: Collection[str]
) -> None:
    text = typed_text.casefold()
    named_characters = characters_by_code(events)

    def fits_text(layout: dict[str, str]) -> bool:
        characters = layout | named_characters
        missing = Counter(text) - Counter(characters.get(event.code) for event in events)
        pairs_in_text = sum(
            "".join(characters.get(code, "\n") for code in pair_code.split(">")) in text
            for pair_code in pair_codes
        )
        return missing.total() <= allowed_missing and pairs_in_text >= MIN_PAIRS_IN_TEXT * len(
            pair_codes
        )

    if not any(fits_text(layout) for layout in LAYOUTS):
        raise InvalidEventsError(KEYS_DO_NOT_MATCH)
