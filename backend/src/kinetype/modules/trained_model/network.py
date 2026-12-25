import hashlib
import io
from collections import defaultdict
from itertools import batched
from pathlib import Path

import numpy as np

from kinetype.modules.keystrokes.events import KeyEvent

KEYS = 50
CLIP_MS = 1500
TIMINGS = 5
CHANNELS = TIMINGS + 1
KEY_CODES = 256
KEY_SIZE = 16
HIDDEN = 64
LAYERS = 2
EMBEDDING = 64
TEXTS_AT_ONCE = 256
DIRECTIONS = ("", "_reverse")

KEY_NUMBERS = {
    "Backspace": 8,
    "Tab": 9,
    "Enter": 13,
    "NumpadEnter": 13,
    "ShiftLeft": 16,
    "ShiftRight": 16,
    "ControlLeft": 17,
    "ControlRight": 17,
    "AltLeft": 18,
    "AltRight": 18,
    "Pause": 19,
    "CapsLock": 20,
    "Escape": 27,
    "Space": 32,
    "PageUp": 33,
    "PageDown": 34,
    "End": 35,
    "Home": 36,
    "ArrowLeft": 37,
    "ArrowUp": 38,
    "ArrowRight": 39,
    "ArrowDown": 40,
    "PrintScreen": 44,
    "Insert": 45,
    "Delete": 46,
    "MetaLeft": 91,
    "MetaRight": 92,
    "ContextMenu": 93,
    "NumpadMultiply": 106,
    "NumpadAdd": 107,
    "NumpadSubtract": 109,
    "NumpadDecimal": 110,
    "NumpadDivide": 111,
    "NumLock": 144,
    "ScrollLock": 145,
    "Semicolon": 186,
    "Equal": 187,
    "Comma": 188,
    "Minus": 189,
    "Period": 190,
    "Slash": 191,
    "Backquote": 192,
    "BracketLeft": 219,
    "Backslash": 220,
    "BracketRight": 221,
    "Quote": 222,
    **{f"Digit{digit}": 48 + digit for digit in range(10)},
    **{f"Numpad{digit}": 96 + digit for digit in range(10)},
    **{f"Key{chr(number)}": number for number in range(65, 91)},
    **{f"F{number}": 111 + number for number in range(1, 13)},
}

Weights = dict[str, np.ndarray]
Text = tuple[list[int], list[int], list[int]]


class WeightsError(Exception):
    pass


def expected_shapes() -> dict[str, tuple[int, ...]]:
    shapes = {"key.weight": (KEY_CODES, KEY_SIZE)}
    for layer in range(LAYERS):
        width = CHANNELS + KEY_SIZE if layer == 0 else 2 * HIDDEN
        for direction in DIRECTIONS:
            name = f"l{layer}{direction}"
            shapes[f"gru.weight_ih_{name}"] = (3 * HIDDEN, width)
            shapes[f"gru.weight_hh_{name}"] = (3 * HIDDEN, HIDDEN)
            shapes[f"gru.bias_ih_{name}"] = (3 * HIDDEN,)
            shapes[f"gru.bias_hh_{name}"] = (3 * HIDDEN,)

    shapes["dense.weight"] = (EMBEDDING, 2 * HIDDEN)
    shapes["dense.bias"] = (EMBEDDING,)
    shapes["scaling"] = (2, TIMINGS)
    return shapes


def load_weights(path: Path) -> tuple[Weights, str]:
    try:
        content = path.read_bytes()
    except OSError as error:
        raise WeightsError(f"Cannot read the weights file: {error.strerror}.") from None

    try:
        with np.load(io.BytesIO(content), allow_pickle=False) as archive:
            weights = {name: archive[name] for name in archive.files}
    except Exception:
        raise WeightsError(
            "The weights file is not a complete .npz file without pickled data."
        ) from None

    check_weights(weights)
    return weights, hashlib.sha256(content).hexdigest()


def check_weights(weights: Weights) -> None:
    shapes = expected_shapes()
    if weights.keys() != shapes.keys():
        raise WeightsError("The weights file does not have the arrays of the network.")

    for name, shape in shapes.items():
        value = weights[name]
        if not isinstance(value, np.ndarray) or value.shape != shape or value.dtype.kind != "f":
            raise WeightsError(f"The array {name} in the weights file does not have its shape.")

        if not np.isfinite(value).all():
            raise WeightsError(f"The array {name} in the weights file has values that are not set.")

    if not (weights["scaling"][1] > 0).all():
        raise WeightsError("The scaling in the weights file has a spread that is not positive.")


def key_number(code: str, key: str) -> int:
    is_character = len(key) == 1 and key.isascii() and key.isalnum()
    if is_character and not code.startswith("Numpad"):
        return ord(key.upper())

    return KEY_NUMBERS.get(code, 0)


def embed(weights: Weights, sentences: list[list[KeyEvent]]) -> np.ndarray:
    return embed_keys(
        weights,
        [
            (
                [round(event.down) for event in events[:KEYS]],
                [round(event.up) for event in events[:KEYS]],
                [key_number(event.code, event.key) for event in events[:KEYS]],
            )
            for events in sentences
        ],
    )


def embed_keys(weights: Weights, texts: list[Text]) -> np.ndarray:
    positions_by_length = defaultdict(list)
    for position, (_, _, keys) in enumerate(texts):
        positions_by_length[min(len(keys), KEYS)].append(position)

    result = np.empty((len(texts), EMBEDDING), np.float32)
    for length, positions in positions_by_length.items():
        for group in batched(positions, TEXTS_AT_ONCE):
            press, release, keys = (
                np.array([texts[position][part][:length] for position in group], np.int64)
                for part in range(3)
            )
            inputs = timing_inputs(weights["scaling"], press, release)
            result[list(group)] = forward(weights, inputs, keys)

    return result


def timing_inputs(scaling: np.ndarray, press: np.ndarray, release: np.ndarray) -> np.ndarray:
    next_press = np.concatenate((press[:, 1:], press[:, -1:]), axis=1)
    next_release = np.concatenate((release[:, 1:], release[:, -1:]), axis=1)
    timings = np.stack(
        (
            release - press,
            next_press - press,
            next_press - release,
            next_release - release,
            next_release - press,
        ),
        axis=-1,
    )
    inputs = np.zeros((*press.shape, CHANNELS), np.float32)
    inputs[..., :TIMINGS] = (np.clip(timings, -CLIP_MS, CLIP_MS) - scaling[0]) / scaling[1]
    inputs[:, -1, 1:TIMINGS] = 0
    inputs[:, -1, TIMINGS] = 1
    return inputs


def sigmoid(value: np.ndarray) -> np.ndarray:
    return 1 / (1 + np.exp(-value))


def gru(weights: Weights, name: str, values: np.ndarray) -> np.ndarray:
    fed = values @ weights[f"gru.weight_ih_{name}"].T + weights[f"gru.bias_ih_{name}"]
    recurrent = weights[f"gru.weight_hh_{name}"].T
    bias = weights[f"gru.bias_hh_{name}"]
    state = np.zeros((len(values), HIDDEN), np.float32)
    output = np.empty((*values.shape[:2], HIDDEN), np.float32)
    for step in range(values.shape[1]):
        back = state @ recurrent + bias
        reset = sigmoid(fed[:, step, :HIDDEN] + back[:, :HIDDEN])
        update = sigmoid(fed[:, step, HIDDEN : 2 * HIDDEN] + back[:, HIDDEN : 2 * HIDDEN])
        new = np.tanh(fed[:, step, 2 * HIDDEN :] + reset * back[:, 2 * HIDDEN :])
        state = (1 - update) * new + update * state
        output[:, step] = state

    return output


def forward(weights: Weights, inputs: np.ndarray, keys: np.ndarray) -> np.ndarray:
    values = np.concatenate((inputs, weights["key.weight"][keys]), axis=-1, dtype=np.float32)
    for layer in range(LAYERS):
        onward = gru(weights, f"l{layer}", values)
        backward = gru(weights, f"l{layer}_reverse", values[:, ::-1])[:, ::-1]
        values = np.concatenate((onward, backward), axis=-1)

    result = values.mean(axis=1) @ weights["dense.weight"].T + weights["dense.bias"]
    return result / np.linalg.norm(result, axis=1, keepdims=True)


def scores(enrolled: np.ndarray, checks: np.ndarray) -> np.ndarray:
    return -np.linalg.norm(checks[:, None] - enrolled[None], axis=-1).mean(axis=1)
