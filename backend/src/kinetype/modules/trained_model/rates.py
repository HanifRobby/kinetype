from collections.abc import Sequence

import numpy as np


def equal_error_rate(genuine: Sequence[float], impostor: Sequence[float]) -> float | None:
    genuine, impostor = np.sort(genuine), np.sort(impostor)
    if not genuine.size or not impostor.size:
        return None

    scores = np.unique(np.concatenate((genuine, impostor)))[::-1]
    thresholds = np.concatenate(([np.inf], scores))
    refused = np.searchsorted(genuine, thresholds)
    accepted = impostor.size - np.searchsorted(impostor, thresholds)
    closest = np.argmin(np.abs(accepted * genuine.size - refused * impostor.size))
    return float(accepted[closest] / impostor.size + refused[closest] / genuine.size) / 2
