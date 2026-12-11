import random
import zlib

PUNCTUATION_CODES = {" ": "Space", ",": "Comma", ".": "Period"}
JITTER_RATIO = 0.03
HOLD_RATIO = 0.6


def key_code(character: str) -> str:
    return PUNCTUATION_CODES.get(character, f"Key{character.upper()}")


def stable_factor(token: str) -> float:
    return 0.7 + (zlib.crc32(token.encode()) % 600) / 1000


def typed_events_for(text: str, rhythm_ms: float, seed: int) -> list[dict]:
    rng = random.Random(seed)
    events = []
    down = 0.0
    previous = None

    for character in text:
        if previous is not None:
            interval = rhythm_ms * stable_factor(previous + character)
            down += interval + rng.gauss(0, interval * JITTER_RATIO)

        hold = rhythm_ms * HOLD_RATIO * stable_factor(character)
        hold += rng.gauss(0, hold * JITTER_RATIO)
        events.append(
            {
                "code": key_code(character),
                "key": character,
                "down": round(down, 1),
                "up": round(down + hold, 1),
            }
        )
        previous = character

    return events
