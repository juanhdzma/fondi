from datetime import date, timedelta

import pytest

from app.periods import bucket_start, period_gain_pct, period_summary

TODAY = date(2026, 9, 28)


def row(fecha, valor, invertido, aportado_cop=None, trm=4000):
    return {"fecha": fecha, "valor": valor, "invertido": invertido, "aportado_cop": invertido * 4000 if aportado_cop is None else aportado_cop, "trm": trm}


def summary(rows, grain, trm=4200, today=TODAY):
    return period_summary(rows, grain, trm, today)


def test_buckets_start_on_monday_the_first_of_the_month_and_january_first():
    assert bucket_start(date(2026, 9, 26), "week") == date(2026, 9, 21)
    assert bucket_start(date(2026, 9, 26), "month") == date(2026, 9, 1)
    assert bucket_start(date(2026, 9, 26), "year") == date(2026, 1, 1)


def test_a_week_crossing_the_year_end_is_one_bucket_starting_on_29_december():
    points = summary([row("2025-12-30", 100, 100), row("2026-01-02", 110, 100), row("2026-01-05", 120, 100)], "week")
    assert [p["inicio"] for p in points] == ["2025-12-29", "2026-01-05"]
    assert points[0]["fecha"] == "2026-01-02"
    assert points[1]["periodo"] == pytest.approx(10)


def test_keeps_the_last_snapshot_per_month_and_nets_out_contributions():
    rows = [row("2026-05-20", 0, 0), row("2026-06-01", 1000, 1000), row("2026-06-30", 1100, 1000),
            row("2026-07-10", 2100, 2000), row("2026-07-31", 2050, 2000)]
    points = summary(rows, "month")
    assert [p["fecha"] for p in points] == ["2026-06-30", "2026-07-31"]
    assert points[0]["periodo"] == pytest.approx(100)
    assert points[1]["periodo"] == pytest.approx(-50)
    assert points[1]["periodo_pct"] == pytest.approx(-50 / 2100 * 100)
    assert points[1]["periodo_cop"] == pytest.approx(-50 * 4000)


def test_exchange_rate_moves_show_up_only_in_the_cop_gain():
    points = summary([row("2026-01-15", 1000, 1000, 4_000_000, 4000), row("2026-02-15", 1000, 1000, 4_000_000, 4400)], "month")
    assert points[1]["periodo"] == 0
    assert points[1]["periodo_cop"] == pytest.approx(400_000)
    assert points[1]["periodo_cop_pct"] == pytest.approx(10)
    assert points[1]["periodo_pct"] == 0


def test_a_row_without_trm_uses_the_one_sent():
    [point] = summary([row("2026-01-15", 1000, 1000, 4_000_000, 0)], "month")
    assert point["trm"] == 4200
    assert point["periodo_cop"] == pytest.approx(1000 * 4200 - 4_000_000)


def test_weeks_and_months_keep_the_last_12_but_years_keep_all():
    weekly = [row((date(2026, 1, 5) + timedelta(weeks=i)).isoformat(), 100 + i, 100) for i in range(20)]
    points = summary(weekly, "week")
    assert len(points) == 12
    assert points[0]["fecha"] == weekly[8]["fecha"]
    assert not any(p["first"] for p in points)
    assert len(summary(weekly, "year")) == 1
    assert len(summary([row(f"{2012 + i}-06-01", 1000 + i, 1000) for i in range(15)], "year")) == 15


def test_a_skipped_period_is_a_gap_and_its_gain_lands_in_the_next_one():
    points = summary([row("2026-06-10", 1000, 1000), row("2026-06-30", 1050, 1000), row("2026-08-20", 1200, 1000)], "month")
    assert [p["gap"] for p in points] == [False, True, False]
    assert points[1]["inicio"] == "2026-07-01"
    assert [p["span"] for p in points] == [1, 0, 2]
    assert points[2]["periodo"] == pytest.approx(150)


def test_a_skipped_year_is_a_gap_and_the_next_year_spans_two():
    points = summary([row("2024-06-01", 1000, 1000), row("2026-03-01", 1300, 1000)], "year")
    assert [p["inicio"] for p in points] == ["2024-01-01", "2025-01-01", "2026-01-01"]
    assert points[2]["span"] == 2


def test_twelve_calendar_weeks_not_twelve_recorded_ones():
    recorded = [row((date(2026, 1, 5) + timedelta(weeks=2 * i)).isoformat(), 100 + i, 100) for i in range(10)]
    points = summary(recorded, "week")
    assert len(points) == 12
    assert sum(p["gap"] for p in points) == 6


def test_first_row_rules():
    kept = summary([row("2026-01-10", 50, 0), row("2026-02-10", 60, 0)], "month")
    assert len(kept) == 2 and kept[0]["first"] and kept[0]["valor"] == 50
    assert len(summary([row("2026-01-10", 0, 100)], "month")) == 1
    skipped = summary([row("2026-01-10", 0, 0), row("2026-02-10", 500, 500)], "month")
    assert len(skipped) == 1 and skipped[0]["first"] and skipped[0]["periodo"] == 0


def test_reports_net_contribution_per_period_and_flags_the_current_one_only_with_a_valuation():
    rows = [row("2026-07-10", 1000, 1000), row("2026-08-05", 1500, 1500), row("2026-08-20", 1520, 1500), row("2026-09-10", 1100, 1000)]
    points = summary(rows, "month")
    assert [p["aporte"] for p in points] == [1000, 500, -500]
    assert [p["first"] for p in points] == [True, False, False]
    assert [p["actual"] for p in points] == [False, False, True]
    assert not summary(rows, "month", today=date(2026, 10, 1))[-1]["actual"]
    assert summary(rows, "year", today=date(2026, 12, 31))[-1]["actual"]


def test_period_gain_pct_is_gain_over_the_capital_at_stake():
    assert period_gain_pct(0, 100, 1100) == pytest.approx(10)
    assert period_gain_pct(0, 100, 100) is None


def test_month_gaps_roll_over_the_year_end():
    points = summary([row("2025-11-10", 1000, 1000), row("2026-02-10", 1100, 1000)], "month")
    assert [p["inicio"] for p in points] == ["2025-11-01", "2025-12-01", "2026-01-01", "2026-02-01"]
    assert [p["span"] for p in points] == [1, 0, 0, 3]
