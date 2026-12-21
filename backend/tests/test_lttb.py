import math

import pytest

from app.figures import lttb_indices


def series(values):
    return list(range(len(values))), values


def test_a_short_series_is_kept_whole():
    ts, values = series([1, 2, 3])
    assert lttb_indices(ts, values, 10) == [0, 1, 2]
    assert lttb_indices(ts, values, 2) == [0, 1, 2]


def test_the_first_and_last_points_always_survive_and_the_budget_is_respected():
    ts, values = series([math.sin(i / 7) * 100 for i in range(1000)])
    kept = lttb_indices(ts, values, 80)

    assert len(kept) == 80 and kept[0] == 0 and kept[-1] == 999
    assert kept == sorted(set(kept))


@pytest.mark.parametrize("spike", [137, 500, 861])
def test_a_lone_peak_and_a_lone_trough_survive_the_downsampling(spike):
    values = [10.0] * 1000
    values[spike] = 1000.0
    values[(spike + 300) % 1000] = -900.0
    ts, _ = series(values)

    kept = lttb_indices(ts, values, 60)

    assert spike in kept and (spike + 300) % 1000 in kept


def test_a_budget_of_three_keeps_the_ends_and_the_most_extreme_middle_point():
    ts, values = series([0, 1, 50, 2, 3, 4, 5, 6, 7, 8])
    assert lttb_indices(ts, values, 3) == [0, 2, 9]


def test_a_series_exactly_as_long_as_the_budget_is_kept_whole():
    ts, values = series([3, 1, 4, 1, 5])
    assert lttb_indices(ts, values, 5) == [0, 1, 2, 3, 4]


def test_a_small_series_keeps_exactly_these_indices():
    ts, values = series([0, 10, 0, 10, 0, 1, 0, 1, 0, 30, 0, 2, 0, 2, 0, 2])
    assert lttb_indices(ts, values, 6) == [0, 1, 4, 9, 11, 15]
