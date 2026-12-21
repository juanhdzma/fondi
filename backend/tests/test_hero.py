import json
from datetime import date
from pathlib import Path

import pytest

from app.db import get_conn, insert_row
from app.hero import build_hero, downsample, range_spot

from .helpers import ADMIN, aporte, retiro

CASES = json.loads((Path(__file__).parent / "fixtures" / "hero-cases.json").read_text())
FIELDS = ("fecha", "eje", "ganancia_periodo", "cambio_pct")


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
def test_endpoint_matches_the_reference_cases(client, case, today):
    today(case["hoy"])
    with get_conn() as conn:
        for row in case["historial"]:
            insert_row(conn, "historial_fondo", row)
        for row in case["movimientos"]:
            insert_row(conn, "movimientos", row)
    r = client.get(f"/api/grafica/hero?trm={case['trm']}")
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


def test_range_spot_places_today_between_min_and_max():
    assert range_spot([10, 20], 15) == {"min": 10, "max": 20, "at": 50.0}
    assert range_spot([10], 15) is None
    assert range_spot([5, 5], 5)["at"] == 50.0


def test_empty_fund_returns_empty_ranges(client):
    body = client.get("/api/grafica/hero").json()
    assert all(r["puntos"] == [] and r["cambio_pct"] is None for r in body["rangos"].values())


def test_an_invalid_trm_is_rejected(client):
    assert client.get("/api/grafica/hero?trm=abc").status_code == 422


def test_trm_spot_only_with_a_real_trm(client, today):
    today("2026-06-15")
    with get_conn() as conn:
        for fecha, valor in (("2026-06-01", 1000), ("2026-06-10", 1100)):
            insert_row(conn, "historial_fondo", {"fecha": fecha, "valor_total": valor, "precio_cuota": 1, "cuotas_circ": valor, "trm": 4000})
    without = client.get("/api/grafica/hero").json()["rangos"]["todo"]
    with_trm = client.get("/api/grafica/hero?trm=4200").json()["rangos"]["todo"]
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


def test_spots_and_changes_of_a_range_use_the_matching_unit(client, today):
    today("2026-06-15")
    _seed_three_valuations()
    whole = client.get("/api/grafica/hero?trm=4200").json()["rangos"]["todo"]
    assert whole["spots"]["usd"] == {"min": 1000, "max": 1200, "at": 50.0}
    assert whole["spots"]["cop"] == {"min": 4_000_000, "max": 4_800_000, "at": pytest.approx(77.5)}
    assert whole["cambio_pct"] == pytest.approx(10.0)
    assert whole["cambio_cop_pct"] == pytest.approx(15.5)
    assert whole["cambio_trm_pct"] == pytest.approx(5.0)


def test_the_peso_change_values_today_at_the_live_rate_like_the_summary(client, today):
    today("2026-06-15")
    _seed_three_valuations()
    with get_conn() as conn:
        insert_row(conn, "historial_fondo", {"fecha": "2026-06-11", "valor_total": 1100, "precio_cuota": 1.1, "cuotas_circ": 1000, "trm": 4000})

    summary = client.get("/api/resumen?trm=5000").json()
    hero = client.get("/api/grafica/hero?trm=5000").json()["rangos"]["todo"]

    assert summary["ganancia_cop"] == 1100 * 5000 - 4_000_000
    assert summary["series"]["ganancia_cop"][-1] == summary["ganancia_cop"]
    assert hero["cambio_cop_pct"] == pytest.approx(summary["ganancia_cop"] / (1100 * 5000 - summary["ganancia_cop"]) * 100)


def test_a_range_with_a_single_point_has_no_rate_change(client, today):
    today("2026-06-01")
    with get_conn() as conn:
        insert_row(conn, "historial_fondo", {"fecha": "2026-06-01", "valor_total": 1000, "precio_cuota": 1, "cuotas_circ": 1000, "trm": 4000})
    one = client.get("/api/grafica/hero?trm=4200").json()["rangos"]["todo"]
    assert len(one["puntos"]) == 1
    assert one["cambio_trm_pct"] is None
    assert one["cambio_pct"] is None and one["cambio_cop_pct"] is None
    assert one["puntos"][0]["ganancia_periodo"] == 0 and one["puntos"][0]["cambio_pct"] is None
    assert one["spots"] == {"usd": None, "cop": None, "trm": None}


def test_points_only_carry_what_the_chart_reads(client, today):
    today("2026-06-15")
    _seed_three_valuations()
    point = client.get("/api/grafica/hero").json()["rangos"]["todo"]["puntos"][0]
    assert set(point) == {"fecha", "eje", "ganancia_periodo", "cambio_pct"}


@pytest.mark.team
def test_the_hero_ends_on_the_same_gain_as_the_summary_when_the_last_valuation_is_a_withdrawal(client, today):
    today("2026-05-10")
    client.post("/api/movimiento", headers=ADMIN, json=aporte(fecha="2026-05-01T10:00", monto=100, fondo={"valor_total": 100, "trm": 4000}))
    client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-05-02T10:00", "valor_total": 150, "trm": 4000})
    withdrawal = client.post("/api/movimiento", headers=ADMIN, json=retiro(
        fecha="2026-05-03T10:00", monto=60, fondo={"valor_total": 90, "trm": 4000},
    ))
    assert withdrawal.status_code == 201, withdrawal.text

    hero = client.get("/api/grafica/hero?trm=4000").json()["rangos"]["todo"]["puntos"]
    summary = client.get("/api/resumen?trm=4000").json()

    assert hero[-1]["ganancia_periodo"] == pytest.approx(summary["ganancia"]) == pytest.approx(50)
    assert "2026-05-03T10:00" in [p["fecha"] for p in hero]


def test_the_peso_change_discounts_what_was_contributed_inside_the_range():
    historial = [
        {"fecha": "2026-05-01", "valor_total": 100, "precio_cuota": 1, "cuotas_circ": 100, "trm": 4000},
        {"fecha": "2026-05-05", "valor_total": 200, "precio_cuota": 1, "cuotas_circ": 200, "trm": 5000},
    ]
    movimientos = [
        {"fecha": "2026-05-01", "persona": "Ana", "tipo": "aporte", "monto": 100, "precio_cuota_dia": 1, "cuotas": 100, "monto_cop": 400000, "trm_dia": 4000},
        {"fecha": "2026-05-05", "persona": "Ana", "tipo": "aporte", "monto": 100, "precio_cuota_dia": 1, "cuotas": 100, "monto_cop": 500000, "trm_dia": 5000},
    ]

    todo = build_hero(historial, movimientos, date(2026, 5, 5), 5000)["rangos"]["todo"]

    assert todo["cambio_cop_pct"] == pytest.approx(100000 / 900000 * 100)
    assert todo["cambio_pct"] == pytest.approx(0)
    assert todo["spots"]["cop"]["max"] == 200 * 5000


@pytest.mark.team
def test_the_whole_period_return_matches_the_summary_after_a_withdrawal(client, today):
    today("2026-01-15")
    client.post("/api/movimiento", headers=ADMIN, json=aporte(fecha="2026-01-01T09:00", monto=100, fondo={"valor_total": 100, "trm": 4000}))
    client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-01-05T09:00", "valor_total": 150, "trm": 4000})
    client.post("/api/movimiento", headers=ADMIN, json=retiro(fecha="2026-01-10T09:00", monto=60, fondo={"valor_total": 90, "trm": 4000}))

    whole = client.get("/api/grafica/hero?trm=4000").json()["rangos"]["todo"]
    summary = client.get("/api/resumen?trm=4000").json()

    assert summary["ganancia_pct"] == pytest.approx(50)
    assert whole["cambio_pct"] == pytest.approx(summary["ganancia_pct"])
    assert whole["cambio_cop_pct"] == pytest.approx(summary["ganancia_cop_pct"])


@pytest.mark.parametrize("rango", ["1W", "2W", "1M", "3M", "6M", "1A"])
def test_the_peso_change_of_a_bounded_range_is_measured_from_its_first_point(rango):
    historial = [
        {"fecha": "2025-01-01", "valor_total": 100, "precio_cuota": 1, "cuotas_circ": 100, "trm": 4000},
        {"fecha": "2026-05-05", "valor_total": 120, "precio_cuota": 1.2, "cuotas_circ": 100, "trm": 4000},
        {"fecha": "2026-05-10", "valor_total": 132, "precio_cuota": 1.32, "cuotas_circ": 100, "trm": 4000},
    ]
    movimientos = [
        {"fecha": "2025-01-01", "persona": "Ana", "tipo": "aporte", "monto": 100, "precio_cuota_dia": 1, "cuotas": 100, "monto_cop": 400000, "trm_dia": 4000},
    ]

    bounded = build_hero(historial, movimientos, date(2026, 5, 10), 4000)["rangos"][rango]

    first, last = bounded["puntos"][0], bounded["puntos"][-1]
    assert first["ganancia_periodo"] == 0 and last["ganancia_periodo"] == pytest.approx(32)
    assert bounded["cambio_cop_pct"] == pytest.approx(bounded["cambio_pct"])
    assert bounded["cambio_cop_pct"] > 0
