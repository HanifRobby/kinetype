import math
import random

import pytest

from kinetype.modules.keystrokes.features import DigraphTiming
from kinetype.modules.keystrokes.verifier import build_profile, score_attempt
from kinetype.modules.trained_model.present_method import PairTimings


def random_digraphs(rng, pairs, spread):
    codes = rng.sample([f"Key{n}>Key{n + 1}" for n in range(60)], pairs)
    return {
        code: [
            DigraphTiming(
                pair_code=code,
                label=code,
                down_down=round(rng.gauss(180, spread), 1),
                up_down=round(rng.gauss(90, spread), 1),
                hold_first=round(rng.gauss(90, spread), 1),
            )
            for _ in range(rng.choice([1, 1, 2, 3]))
        ]
        for code in codes
    }


@pytest.mark.parametrize("spread", [0, 0.1, 5, 40, 400])
def test_scores_are_the_scores_of_the_verifier(spread):
    rng = random.Random(int(spread * 10))
    profile = build_profile([random_digraphs(rng, 45, spread) for _ in range(5)])
    checks = [random_digraphs(rng, rng.choice([0, 5, 12, 40, 55]), spread) for _ in range(200)]
    table = PairTimings()
    for check in checks:
        table.add(check)

    expected = [score_attempt(check, profile).score for check in checks]

    assert table.scores(profile).tolist() == [
        -math.inf if score is None else score for score in expected
    ]


def test_a_score_between_two_steps_is_rounded_as_the_verifier_rounds_it():
    def sample(down_downs):
        return {
            f"A{n}": [DigraphTiming(f"A{n}", "a", down_down, 0.0, 0.0)]
            for n, down_down in enumerate(down_downs)
        }

    profile = build_profile([sample([100.0] * 12)])
    check = sample([100.0 + 1.5 * part for part in (5, 4, 0, 2, 2, 1, 3, 5, 0, 2, 1, 2)])
    table = PairTimings()
    table.add(check)

    assert table.scores(profile)[0] == score_attempt(check, profile).score


def test_no_checks_give_no_scores():
    assert PairTimings().scores({}).tolist() == []
