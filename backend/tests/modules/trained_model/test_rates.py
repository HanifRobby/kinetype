import math

import pytest

from kinetype.modules.trained_model.rates import equal_error_rate

REFUSED = -math.inf


@pytest.mark.parametrize(
    ("genuine", "impostor", "rate"),
    [
        ([3, 2], [1, 0], 0.0),
        ([1, 0], [3, 2], 1.0),
        ([3, 1], [2, 0], 0.5),
        ([5, 4, 3, 2], [3.5, 1], 0.5),
        ([5, 4, 3, 2], [4.5, 1, 0, 0], 0.25),
        ([2, REFUSED], [1, 0], 0.5),
        ([3, 1], [2, REFUSED], 0.5),
        ([3, 2], [REFUSED, REFUSED], 0.0),
        ([REFUSED], [REFUSED], 0.5),
        ([3, 3, 3], [1], 0.0),
    ],
)
def test_equal_error_rate_of_cases_worked_out_by_hand(genuine, impostor, rate):
    assert equal_error_rate(genuine, impostor) == pytest.approx(rate)


@pytest.mark.parametrize(("genuine", "impostor"), [([], [1]), ([1], []), ([], [])])
def test_equal_error_rate_needs_both_groups(genuine, impostor):
    assert equal_error_rate(genuine, impostor) is None
