import json
from pathlib import Path

import pytest

from app.db import get_conn, insert_row
from app.figures import resolve_trm
from app.summary import build_resumen

from .helpers import ADMIN, aporte, assert_same

CASES = json.loads((Path(__file__).parent / "fixtures" / "resumen-cases.json").read_text())


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_build_resumen_matches_the_reference_cases(case):
    actual = build_resumen(case["historial"], case["movimientos"], case["participantes"], case["trm"])
    assert_same(actual, case["expected"])


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_endpoint_matches_the_reference_cases(client, case):

    with get_conn() as conn:
        for row in case["historial"]:
            insert_row(conn, "historial_fondo", row)
        for row in case["movimientos"]:
            insert_row(conn, "movimientos", row)
        for row in case["participantes"]:
            insert_row(conn, "participantes_config", row)
    query = f"?trm={case['trm']}" if case["trm"] else ""
    r = client.get(f"/api/resumen{query}")
    assert r.status_code == 200
    assert_same(r.json(), case["expected"])


def test_resolve_trm_prefers_the_sent_rate_then_the_latest_valuation_then_one():
    historial = [{"fecha": "2026-01-01", "trm": 3900}, {"fecha": "2026-02-01", "trm": 0}]
    assert resolve_trm(4200, historial) == 4200
    assert resolve_trm(None, historial) == 3900
    assert resolve_trm(0, historial) == 3900
    assert resolve_trm(None, []) == 1.0


def test_empty_fund_has_no_valuation_and_no_steps(client):
    body = client.get("/api/resumen").json()
    assert body["tiene_valuacion"] is False
    assert body["participantes"] == []
    assert body["pasos"] == {"hay_participantes": False, "hay_movimientos": False}


@pytest.mark.parametrize("query", ["?trm=abc", "?trm=inf", "?trm=nan", "?trm=1e12"])
def test_invalid_trm_is_rejected_in_spanish(client, query):
    r = client.get(f"/api/resumen{query}")
    assert r.status_code == 422
    assert isinstance(r.json()["detail"], str)


def test_non_positive_trm_falls_back_to_the_stored_rate(client):
    client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-01-10", "valor_total": 100, "trm": 3900})
    assert client.get("/api/resumen?trm=-5").json()["valor_cop"] == 390000


@pytest.mark.team
def test_resumen_is_public_and_not_cached_by_writes(client):
    from .helpers import ADMIN, aporte

    assert client.get("/api/resumen").status_code == 200
    client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=1000, fondo={"valor_total": 1000, "trm": 4000}))
    body = client.get("/api/resumen").json()
    assert body["participantes"][0]["nombre"] == "Ana"
    assert body["participantes"][0]["participacion_pct"] == pytest.approx(100)
    assert body["valor_cop"] == pytest.approx(1000 * 4000)


def test_a_float_residue_of_shares_is_not_listed_as_a_participant():
    from app.summary import build_resumen
    historial = [{"fecha": "2026-01-01", "valor_total": 100, "precio_cuota": 1, "cuotas_circ": 100, "trm": 4000}]
    movs = [
        {"fecha": "2026-01-01", "persona": "Ana", "tipo": "aporte", "monto": 100, "precio_cuota_dia": 1, "cuotas": 100, "monto_cop": 400000, "trm_dia": 4000},
        {"fecha": "2026-01-01", "persona": "Dani", "tipo": "aporte", "monto": 0.000001, "precio_cuota_dia": 1, "cuotas": 5e-7, "monto_cop": 4, "trm_dia": 4000},
        {"fecha": "2026-01-01", "persona": "Eva", "tipo": "aporte", "monto": 0.000002, "precio_cuota_dia": 1, "cuotas": 2e-6, "monto_cop": 8, "trm_dia": 4000},
    ]
    log = [{"fecha": "2026-01-01", "nombre": n, "accion": "agregar"} for n in ("Ana", "Dani", "Eva")]
    names = [p["nombre"] for p in build_resumen(historial, movs, log)["participantes"]]
    assert names == ["Ana", "Eva"]
