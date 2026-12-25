from pathlib import Path

import numpy as np


def random_weights(seed: int = 0) -> dict[str, np.ndarray]:
    rng = np.random.default_rng(seed)

    def values(*shape: int) -> np.ndarray:
        return rng.normal(0, 0.3, shape).astype(np.float32)

    weights = {"key.weight": values(256, 16)}
    for layer, width in ((0, 22), (1, 128)):
        for name in (f"l{layer}", f"l{layer}_reverse"):
            weights[f"gru.weight_ih_{name}"] = values(192, width)
            weights[f"gru.weight_hh_{name}"] = values(192, 64)
            weights[f"gru.bias_ih_{name}"] = values(192)
            weights[f"gru.bias_hh_{name}"] = values(192)

    weights["dense.weight"] = values(64, 128)
    weights["dense.bias"] = values(64)
    weights["scaling"] = np.array([[90, 180, 90, 180, 270], [30, 120, 110, 120, 130]], np.float64)
    return weights


def write_weights(path: Path, weights: dict[str, np.ndarray] | None = None) -> Path:
    with path.open("wb") as handle:
        np.savez(handle, **(random_weights() if weights is None else weights))

    return path
