from collections import defaultdict
from dataclasses import dataclass
from itertools import pairwise

from kinetype.modules.keystrokes.events import KeyEvent

MODIFIER_PREFIXES = ("Shift", "Control", "Alt", "Meta")


@dataclass(frozen=True)
class DigraphTiming:
    pair_code: str
    label: str
    down_down: float
    up_down: float
    hold_first: float


def is_excluded_key(event: KeyEvent) -> bool:
    return (
        event.code == "Backspace"
        or event.code == "CapsLock"
        or event.code.startswith(MODIFIER_PREFIXES)
    )


def key_label(event: KeyEvent) -> str:
    return "␣" if event.key == " " else event.key.lower()


def extract_digraphs(
    events: list[KeyEvent], outlier_gap_ms: float
) -> dict[str, list[DigraphTiming]]:
    digraphs: dict[str, list[DigraphTiming]] = defaultdict(list)

    for first, second in pairwise(events):
        down_down = second.down - first.down
        if is_excluded_key(first) or is_excluded_key(second) or down_down > outlier_gap_ms:
            continue

        pair_code = f"{first.code}>{second.code}"
        digraphs[pair_code].append(
            DigraphTiming(
                pair_code=pair_code,
                label=f"{key_label(first)}→{key_label(second)}",
                down_down=down_down,
                up_down=second.down - first.up,
                hold_first=first.up - first.down,
            )
        )

    return dict(digraphs)
