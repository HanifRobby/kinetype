from collections import defaultdict
from dataclasses import dataclass
from itertools import pairwise
from typing import Literal

from kinetype.modules.keystrokes.events import KeyEvent

MODIFIER_PREFIXES = ("Shift", "Control", "Alt", "Meta")

SkipReason = Literal["excluded_key", "long_pause"]


@dataclass(frozen=True)
class DigraphTiming:
    pair_code: str
    label: str
    down_down: float
    up_down: float
    hold_first: float


def is_modifier(event: KeyEvent) -> bool:
    return event.code == "CapsLock" or event.code.startswith(MODIFIER_PREFIXES)


def is_excluded_key(event: KeyEvent) -> bool:
    return event.code == "Backspace" or is_modifier(event)


def key_label(event: KeyEvent) -> str:
    return "␣" if event.key == " " else event.key.lower()


def pair_label(first: KeyEvent, second: KeyEvent) -> str:
    return f"{key_label(first)}→{key_label(second)}"


def pair_code(first: KeyEvent, second: KeyEvent) -> str:
    return f"{first.code}>{second.code}"


def is_long_pause(first: KeyEvent, second: KeyEvent, outlier_gap_ms: float) -> bool:
    return second.down - first.down > outlier_gap_ms


def skip_reason(first: KeyEvent, second: KeyEvent, outlier_gap_ms: float) -> SkipReason | None:
    if is_excluded_key(first) or is_excluded_key(second):
        return "excluded_key"

    return "long_pause" if is_long_pause(first, second, outlier_gap_ms) else None


def extract_digraphs(
    events: list[KeyEvent], outlier_gap_ms: float
) -> dict[str, list[DigraphTiming]]:
    digraphs: dict[str, list[DigraphTiming]] = defaultdict(list)

    for first, second in pairwise(events):
        if skip_reason(first, second, outlier_gap_ms) is not None:
            continue

        code = pair_code(first, second)
        digraphs[code].append(
            DigraphTiming(
                pair_code=code,
                label=pair_label(first, second),
                down_down=second.down - first.down,
                up_down=second.down - first.up,
                hold_first=first.up - first.down,
            )
        )

    return dict(digraphs)
