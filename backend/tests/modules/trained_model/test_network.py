import hashlib
import math
import random

import numpy as np
import pytest
from weights_factory import random_weights, write_weights

from kinetype.modules.keystrokes.events import KeyEvent
from kinetype.modules.trained_model import network


def events_of_length(length: int, seed: int = 1) -> list[KeyEvent]:
    rng = random.Random(seed)
    events = []
    down = 0.0
    for _ in range(length):
        down += rng.uniform(30, 400)
        letter = rng.choice("abcdefghij")
        events.append(
            KeyEvent(
                code=f"Key{letter.upper()}",
                key=letter,
                down=down,
                up=down + rng.uniform(20, 200),
            )
        )

    return events


def sigmoid(value: float) -> float:
    return 1 / (1 + math.exp(-value))


def dot(row, vector) -> float:
    return sum(float(a) * float(b) for a, b in zip(row, vector, strict=True))


def plain_gru(weights, name, inputs):
    state = [0.0] * 64
    outputs = []
    for value in inputs:
        fed = [
            dot(weights[f"gru.weight_ih_{name}"][i], value)
            + float(weights[f"gru.bias_ih_{name}"][i])
            for i in range(192)
        ]
        back = [
            dot(weights[f"gru.weight_hh_{name}"][i], state)
            + float(weights[f"gru.bias_hh_{name}"][i])
            for i in range(192)
        ]
        following = []
        for unit in range(64):
            reset = sigmoid(fed[unit] + back[unit])
            update = sigmoid(fed[64 + unit] + back[64 + unit])
            new = math.tanh(fed[128 + unit] + reset * back[128 + unit])
            following.append((1 - update) * new + update * state[unit])

        state = following
        outputs.append(state)

    return outputs


def plain_embedding(weights, events):
    events = events[:50]
    press = [round(event.down) for event in events]
    release = [round(event.up) for event in events]
    mean, spread = weights["scaling"]
    values = []
    for i, event in enumerate(events):
        last = i == len(events) - 1
        following = i if last else i + 1
        timings = [
            release[i] - press[i],
            press[following] - press[i],
            press[following] - release[i],
            release[following] - release[i],
            release[following] - press[i],
        ]
        scaled = [
            (max(-1500, min(1500, timing)) - mean[n]) / spread[n]
            for n, timing in enumerate(timings)
        ]
        if last:
            scaled[1:] = [0.0] * 4

        key = network.key_number(event.code, event.key)
        values.append([*scaled, float(last), *weights["key.weight"][key]])

    for layer in (0, 1):
        forward = plain_gru(weights, f"l{layer}", values)
        backward = plain_gru(weights, f"l{layer}_reverse", values[::-1])[::-1]
        values = [f + b for f, b in zip(forward, backward, strict=True)]

    pooled = [sum(column) / len(values) for column in zip(*values, strict=True)]
    result = [
        dot(weights["dense.weight"][i], pooled) + float(weights["dense.bias"][i]) for i in range(64)
    ]
    norm = math.sqrt(sum(value * value for value in result))
    return [value / norm for value in result]


@pytest.mark.parametrize("length", [1, 49, 50, 51])
def test_network_matches_a_plain_loop_version(length):
    weights = random_weights()
    events = events_of_length(length)

    result = network.embed(weights, [events])

    assert result.shape == (1, 64)
    np.testing.assert_allclose(result[0], plain_embedding(weights, events), atol=1e-4)


def test_only_the_first_50_keys_count():
    weights = random_weights()
    events = events_of_length(51)

    np.testing.assert_array_equal(
        network.embed(weights, [events]), network.embed(weights, [events[:50]])
    )


def test_sentences_of_different_lengths_keep_their_order():
    weights = random_weights()
    sentences = [events_of_length(length, seed=length) for length in (7, 50, 3, 7)]

    together = network.embed(weights, sentences)

    for row, sentence in zip(together, sentences, strict=True):
        np.testing.assert_allclose(row, network.embed(weights, [sentence])[0], atol=1e-6)


def test_times_are_used_as_whole_milliseconds():
    weights = random_weights()
    events = events_of_length(10)
    whole = [e.model_copy(update={"down": round(e.down), "up": round(e.up)}) for e in events]

    np.testing.assert_array_equal(network.embed(weights, [events]), network.embed(weights, [whole]))


def test_score_is_minus_the_mean_distance_to_the_enrollment():
    enrolled = np.array([[0.0, 0.0], [3.0, 4.0]])
    checks = np.array([[0.0, 0.0], [3.0, 4.0], [6.0, 8.0]])

    np.testing.assert_allclose(network.scores(enrolled, checks), [-2.5, -2.5, -7.5])


@pytest.mark.parametrize(
    ("code", "key", "number"),
    [
        ("KeyA", "a", 65),
        ("KeyQ", "a", 65),
        ("KeyA", "A", 65),
        ("KeyM", "é", 77),
        ("Digit1", "1", 49),
        ("Digit1", "!", 49),
        ("Numpad1", "1", 97),
        ("NumpadEnter", "Enter", 13),
        ("Space", " ", 32),
        ("ShiftLeft", "Shift", 16),
        ("ShiftRight", "Shift", 16),
        ("ControlLeft", "Control", 17),
        ("AltRight", "AltGraph", 18),
        ("Backspace", "Backspace", 8),
        ("Enter", "Enter", 13),
        ("Tab", "Tab", 9),
        ("CapsLock", "CapsLock", 20),
        ("ArrowLeft", "ArrowLeft", 37),
        ("Delete", "Delete", 46),
        ("Semicolon", ":", 186),
        ("Equal", "=", 187),
        ("Comma", ",", 188),
        ("Minus", "-", 189),
        ("Period", ".", 190),
        ("Slash", "?", 191),
        ("Backquote", "`", 192),
        ("BracketLeft", "[", 219),
        ("Backslash", "\\", 220),
        ("BracketRight", "]", 221),
        ("Quote", "'", 222),
        ("SomethingElse", "Unidentified", 0),
        ("", "²", 0),
    ],
)
def test_key_numbers(code, key, number):
    assert network.key_number(code, key) == number


def test_weights_load_with_the_digest_of_the_file(tmp_path):
    path = write_weights(tmp_path / "weights.npz")

    weights, digest = network.load_weights(path)

    assert set(weights) == set(random_weights())
    assert digest == hashlib.sha256(path.read_bytes()).hexdigest()


def changed(**changes):
    weights = random_weights() | changes
    return {name: value for name, value in weights.items() if value is not None}


@pytest.mark.parametrize(
    "weights",
    [
        changed(**{"dense.bias": None}),
        changed(extra=np.zeros(1, np.float32)),
        changed(**{"dense.bias": np.zeros(63, np.float32)}),
        changed(**{"dense.bias": np.full(64, np.nan, np.float32)}),
        changed(**{"dense.bias": np.full(64, "x")}),
        changed(**{"dense.bias": np.array([{}] * 64, dtype=object)}),
        changed(scaling=np.zeros((2, 5))),
    ],
    ids=["missing", "extra", "shape", "nan", "text", "pickled", "no spread"],
)
def test_weights_that_do_not_fit_are_refused(tmp_path, weights):
    path = write_weights(tmp_path / "weights.npz", weights)

    with pytest.raises(network.WeightsError) as error:
        network.load_weights(path)

    assert "\n" not in str(error.value)


@pytest.mark.parametrize("content", [b"", b"not a zip file", "short", "npy", "pickle"])
def test_files_that_are_no_weights_file_are_refused(tmp_path, content):
    path = write_weights(tmp_path / "weights.npz")
    if content == "short":
        content = path.read_bytes()[:1000]
    elif content == "npy":
        np.save(tmp_path / "one.npy", np.zeros(3))
        content = (tmp_path / "one.npy").read_bytes()
    elif content == "pickle":
        import pickle

        content = pickle.dumps({"scaling": 1})

    path.write_bytes(content)

    with pytest.raises(network.WeightsError):
        network.load_weights(path)


def test_missing_weights_file_is_refused(tmp_path):
    with pytest.raises(network.WeightsError):
        network.load_weights(tmp_path / "nothing.npz")
