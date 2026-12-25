from statistics import mean

import numpy as np

from kinetype.modules.keystrokes.features import DigraphTiming
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS as SETTINGS
from kinetype.modules.keystrokes.verifier import Profile

ROUNDING_DOUBT = 1e-6


class PairTimings:
    def __init__(self) -> None:
        self.columns: dict[str, int] = {}
        self.checks: list[tuple[np.ndarray, np.ndarray]] = []
        self.padded: tuple[np.ndarray, np.ndarray] | None = None

    def add(self, digraphs: dict[str, list[DigraphTiming]]) -> None:
        columns = [self.columns.setdefault(code, len(self.columns)) for code in digraphs]
        values = [
            [
                mean(timing.down_down for timing in timings),
                mean(timing.up_down for timing in timings),
                mean(timing.hold_first for timing in timings),
            ]
            for timings in digraphs.values()
        ]
        self.checks.append((np.array(columns, np.int32), np.array(values).reshape(-1, 3)))
        self.padded = None

    def pad(self) -> tuple[np.ndarray, np.ndarray]:
        if self.padded is None:
            width = max(len(columns) for columns, _ in self.checks)
            all_columns = np.full((len(self.checks), width), -1, np.int32)
            all_values = np.zeros((len(self.checks), width, 3))
            for row, (columns, values) in enumerate(self.checks):
                all_columns[row, : len(columns)] = columns
                all_values[row, : len(columns)] = values

            self.padded = all_columns, all_values

        return self.padded

    def scores(self, profile: Profile) -> np.ndarray:
        if not self.checks:
            return np.empty(0)

        columns, values = self.pad()
        centers = np.zeros((len(self.columns) + 1, 3))
        spreads = np.ones((len(self.columns) + 1, 3))
        known = np.zeros(len(self.columns) + 1, bool)
        for code, pair in profile.items():
            if (column := self.columns.get(code)) is not None:
                centers[column] = pair.median_down_down, pair.median_up_down, pair.median_hold
                spreads[column] = pair.mad_down_down, pair.mad_up_down, pair.mad_hold
                known[column] = True

        spreads += SETTINGS.mad_epsilon_ms
        distances = np.minimum(
            np.abs(values - centers[columns]) / spreads[columns], SETTINGS.distance_clip
        )
        shared = known[columns]
        counts = shared.sum(axis=1)
        enough = counts >= SETTINGS.min_shared_pairs
        totals = (distances.mean(axis=2) * shared).sum(axis=1)
        unrounded = 1 - totals / np.maximum(counts, 1) / SETTINGS.distance_clip

        result = np.full(len(self.checks), -np.inf)
        result[enough] = [round(value, 2) for value in unrounded[enough].tolist()]
        doubtful = enough & (np.abs(unrounded * 100 % 1 - 0.5) < ROUNDING_DOUBT)
        for row in np.flatnonzero(doubtful):
            exact = mean(mean(pair) for pair in distances[row][shared[row]].tolist())
            result[row] = round(1 - exact / SETTINGS.distance_clip, 2)

        return result
