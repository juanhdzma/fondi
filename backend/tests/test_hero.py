import json
from datetime import date
from pathlib import Path

import pytest

from app.db import get_conn, insert_row
from app.hero import _months_back, build_hero, downsample, period_gain_pct, range_spot

CASES = json.loads((Path(__file__).parent / "fixtures" / "hero-cases.json").read_text())
FIELDS = ("fecha", "eje", "ganancia_periodo", "cambio_pct", "cambio_cop_pct")


def assert_points(actual, expected, label):
    assert len(actual) == len(expected), label
    for index, (got, want) in enumerate(zip(actual, expected)):
        for field in FIELDS:
            if want[field] is None or isinstance(want[field], str):
                assert got[field] == want[field], f"{label}[{index}].{field}"
            else:
                assert got[field] == pytest.approx(want[field], rel=1e-9, abs=1e-9), f"{label}[{index}].{field}"


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_build_hero_matches_the_reference_cases(case):
    hero = build_hero(case["historial"], case["movimientos"], date.fromisoformat(case["hoy"]), case["trm"])
    for key, expected in case["rangos"].items():
        assert_points(hero["rangos"][key]["puntos"], expected, f"{case['name']}:{key}")


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_endpoint_matches_the_reference_cases(client, case):
    with get_conn() as conn:
        for row in case["historial"]:
            insert_row(conn, "historial_fondo", row)
        for row in case["movimientos"]:
            insert_row(conn, "movimientos", row)
    r = client.get(f"/api/grafica/hero?trm={case['trm']}&hoy={case['hoy']}")
    assert r.status_code == 200
    for key, expected in case["rangos"].items():
        assert_points(r.json()["rangos"][key]["puntos"], expected, f"{case['name']}:{key}")


def test_downsampled_series_keeps_the_endpoints_and_the_budget():
    big = next(c for c in CASES if c["name"] == "big-downsampled")
    points = build_hero(big["historial"], big["movimientos"], date.fromisoformat(big["hoy"]), 4000)["rangos"]["todo"]["puntos"]
    assert len(points) == 150
    assert points[0]["fecha"] == "2025-01-01"


def test_downsample_leaves_short_series_alone():
    points = [{"eje": "2026-01-01", "recortado": False, "ganancia": 1.0}] * 5
    assert downsample(points) is points


@pytest.mark.parametrize("today,months,expected", [
    (date(2026, 3, 31), 1, date(2026, 2, 28)),
    (date(2028, 2, 29), 12, date(2027, 2, 28)),
    (date(2026, 1, 15), 3, date(2025, 10, 15)),
])
def test_months_back_clamps_the_day_to_the_target_month(today, months, expected):
    assert _months_back(today, months) == expected


def test_period_gain_pct_is_gain_over_the_capital_at_stake():
    assert period_gain_pct(100, 150, 1650) == pytest.approx(50 / 1600 * 100)
    assert period_gain_pct(0, 100, 100) is None


def test_range_spot_places_today_between_min_and_max():
    assert range_spot([10, 20], 15) == {"min": 10, "max": 20, "at": 50.0}
    assert range_spot([10], 15) is None
    assert range_spot([5, 5], 5)["at"] == 50.0


def test_empty_fund_returns_empty_ranges(client):
    body = client.get("/api/grafica/hero").json()
    assert all(r["puntos"] == [] and r["cambio_pct"] is None for r in body["rangos"].values())


def test_invalid_trm_and_date_are_rejected(client):
    assert client.get("/api/grafica/hero?trm=abc").status_code == 422
    assert client.get("/api/grafica/hero?hoy=ayer").status_code == 422


def test_trm_spot_only_with_a_real_trm(client):
    with get_conn() as conn:
        for fecha, valor in (("2026-06-01", 1000), ("2026-06-10", 1100)):
            insert_row(conn, "historial_fondo", {"fecha": fecha, "valor_total": valor, "precio_cuota": 1, "cuotas_circ": valor, "trm": 4000})
    without = client.get("/api/grafica/hero?hoy=2026-06-15").json()["rangos"]["todo"]
    with_trm = client.get("/api/grafica/hero?hoy=2026-06-15&trm=4200").json()["rangos"]["todo"]
    assert without["spots"]["trm"] is None and without["cambio_trm_pct"] is None
    assert with_trm["spots"]["trm"]["max"] == 4200
    assert with_trm["cambio_trm_pct"] == pytest.approx(5.0)


def _seed_three_valuations():
    with get_conn() as conn:
        insert_row(conn, "movimientos", {
            "fecha": "2026-06-01", "persona": "Ana", "tipo": "aporte", "monto": 1000, "precio_cuota_dia": 1,
            "cuotas": 1000, "monto_cop": 4_000_000, "trm_dia": 4000,
        })
        for fecha, valor in (("2026-06-01", 1000), ("2026-06-05", 1200), ("2026-06-10", 1100)):
            insert_row(conn, "historial_fondo", {"fecha": fecha, "valor_total": valor, "precio_cuota": valor / 1000, "cuotas_circ": 1000, "trm": 4000})


def test_spots_and_changes_of_a_range_use_the_matching_unit(client):
    _seed_three_valuations()
    whole = client.get("/api/grafica/hero?hoy=2026-06-15&trm=4200").json()["rangos"]["todo"]
    assert whole["spots"]["usd"] == {"min": 1000, "max": 1200, "at": 50.0}
    assert whole["spots"]["cop"] == {"min": 4_000_000, "max": 4_800_000, "at": pytest.approx(77.5)}
    assert whole["cambio_pct"] == pytest.approx(10.0)
    assert whole["cambio_cop_pct"] == pytest.approx(10.0)
    assert whole["cambio_trm_pct"] == pytest.approx(5.0)


def test_a_range_with_a_single_point_has_no_rate_change(client):
    with get_conn() as conn:
        insert_row(conn, "historial_fondo", {"fecha": "2026-06-01", "valor_total": 1000, "precio_cuota": 1, "cuotas_circ": 1000, "trm": 4000})
    one = client.get("/api/grafica/hero?hoy=2026-06-01&trm=4200").json()["rangos"]["todo"]
    assert len(one["puntos"]) == 1
    assert one["cambio_trm_pct"] is None


def test_points_only_carry_what_the_chart_reads(client):
    _seed_three_valuations()
    point = client.get("/api/grafica/hero?hoy=2026-06-15").json()["rangos"]["todo"]["puntos"][0]
    assert set(point) == {"fecha", "eje", "ganancia_periodo", "cambio_pct", "cambio_cop_pct"}
