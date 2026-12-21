import json
from datetime import date, timedelta
from pathlib import Path

import pytest

from app.db import get_conn, insert_row
from app.domain import SPARKLINE_MAX_POINTS
from app.figures import resolve_trm
from app.summary import build_resumen

from .helpers import ADMIN, aporte, assert_same, retiro

CASES = json.loads((Path(__file__).parent / "fixtures" / "resumen-cases.json").read_text())
for _case in CASES:
    _case["setup"] = {**_case["expected"].pop("pasos"), "hay_valuacion": _case["expected"]["tiene_valuacion"]}
    for _person in _case["expected"]["participantes"]:
        _person.pop("cuotas")


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_build_resumen_matches_the_reference_cases(case):
    actual = build_resumen(case["historial"], case["movimientos"], case["participantes"], case["trm"])
    assert_same(actual, case["expected"])


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_setup_steps_report_what_is_done(case):
    actual = build_resumen(case["historial"], case["movimientos"], case["participantes"], case["trm"])["pasos"]
    setup = case["setup"]
    assert [step["hecho"] for step in actual] == [setup["hay_participantes"], setup["hay_movimientos"], setup["hay_valuacion"]]
    assert [step["etiqueta"] for step in actual] == ["Agregar participantes", "Registrar los primeros aportes", "Registrar el valor del fondo"]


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


def test_the_summary_says_which_rate_its_figures_use():
    historial = [{"fecha": "2026-01-01", "valor_total": 100, "precio_cuota": 1, "cuotas_circ": 100, "trm": 4200}]
    assert (lambda r: (r["trm"], r["trm_origen"]))(build_resumen(historial, [], [], 4400)) == (4400, "viva")
    assert (lambda r: (r["trm"], r["trm_origen"]))(build_resumen(historial, [], [], None)) == (4200, "valuacion")
    assert (lambda r: (r["trm"], r["trm_origen"]))(build_resumen([], [], [], None)) == (1.0, "ninguna")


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
    assert body["pasos"] == [
        {"etiqueta": "Agregar participantes", "hecho": False},
        {"etiqueta": "Registrar los primeros aportes", "hecho": False},
        {"etiqueta": "Registrar el valor del fondo", "hecho": False},
    ]


@pytest.mark.parametrize("query", ["?trm=abc", "?trm=inf", "?trm=nan", "?trm=1e12"])
def test_invalid_trm_is_rejected_in_spanish(client, query):
    r = client.get(f"/api/resumen{query}")
    assert r.status_code == 422
    assert isinstance(r.json()["detail"], str)


@pytest.mark.parametrize("value", ["0", "-5"])
def test_a_non_positive_trm_query_is_rejected_like_the_body_field(client, value):
    for path in ("/api/resumen", "/api/grafica/hero", "/api/participantes/Ana"):
        assert client.get(f"{path}?trm={value}").status_code == 422


@pytest.mark.team
def test_resumen_is_public_and_not_cached_by_writes(client):

    assert client.get("/api/resumen").status_code == 200
    client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=1000, fondo={"valor_total": 1000, "trm": 4000}))
    body = client.get("/api/resumen").json()
    assert body["participantes"][0]["nombre"] == "Ana"
    assert body["participantes"][0]["participacion_pct"] == pytest.approx(100)
    assert body["valor_cop"] == pytest.approx(1000 * 4000)


def test_a_float_residue_of_shares_is_not_listed_as_a_participant():
    historial = [{"fecha": "2026-01-01", "valor_total": 100, "precio_cuota": 1, "cuotas_circ": 100, "trm": 4000}]
    movs = [
        {"fecha": "2026-01-01", "persona": "Ana", "tipo": "aporte", "monto": 100, "precio_cuota_dia": 1, "cuotas": 100, "monto_cop": 400000, "trm_dia": 4000},
        {"fecha": "2026-01-01", "persona": "Dani", "tipo": "aporte", "monto": 0.000001, "precio_cuota_dia": 1, "cuotas": 5e-7, "monto_cop": 4, "trm_dia": 4000},
        {"fecha": "2026-01-01", "persona": "Eva", "tipo": "aporte", "monto": 0.000002, "precio_cuota_dia": 1, "cuotas": 2e-6, "monto_cop": 8, "trm_dia": 4000},
    ]
    log = [{"fecha": "2026-01-01", "nombre": n, "accion": "agregar"} for n in ("Ana", "Dani", "Eva")]
    names = [p["nombre"] for p in build_resumen(historial, movs, log)["participantes"]]
    assert names == ["Ana", "Eva"]


def test_resumen_with_movements_but_no_valuation_reports_no_gain():
    movs = [{
        "fecha": "2026-01-01", "persona": "Ana", "tipo": "aporte", "monto": 100, "precio_cuota_dia": 1,
        "cuotas": 100, "monto_cop": 400000, "trm_dia": 4000,
    }]
    log = [{"fecha": "2026-01-01", "nombre": "Ana", "accion": "agregar"}]
    resumen = build_resumen([], movs, log, None)
    assert (resumen["tiene_valuacion"], resumen["ganancia"], resumen["ganancia_cop"], resumen["aportado"]) == (False, 0.0, 0.0, 100)


@pytest.mark.parametrize("pct,shown", [(0.4, 0.0), (0.5, 0.0), (0.6, 0.6), (1.4, 1.4)])
def test_the_hidden_slice_is_dropped_up_to_half_a_percent(pct, shown):
    log = [{"fecha": "2026-01-01", "nombre": name, "accion": "agregar"} for name in ("Ana", "Beto")]
    log.append({"fecha": "2026-01-02", "nombre": "Beto", "accion": "ocultar"})
    hist = [{"fecha": "2026-01-01", "valor_total": 1000, "precio_cuota": 1, "cuotas_circ": 1000, "trm": 4000}]
    base = {"fecha": "2026-01-01", "tipo": "aporte", "precio_cuota_dia": 1, "monto_cop": 1, "trm_dia": 4000}
    movs = [
        {**base, "persona": "Ana", "monto": 100 - pct, "cuotas": 100 - pct},
        {**base, "persona": "Beto", "monto": pct, "cuotas": pct},
    ]
    assert build_resumen(hist, movs, log, 4000)["oculto_pct"] == pytest.approx(shown)


def test_the_latest_rate_is_resolved_whatever_the_row_order():
    rows = [{"fecha": "2026-02-01", "trm": 4100.0}, {"fecha": "2026-01-01", "trm": 3900.0}, {"fecha": "2026-03-01", "trm": 0.0}]
    assert resolve_trm(None, rows) == 4100.0
    assert resolve_trm(4200.0, rows) == 4200.0


def test_long_histories_are_thinned_to_the_sparkline_budget_keeping_the_extremes():


    start = date(2024, 1, 1)
    days = [(start + timedelta(days=i)).isoformat() for i in range(400)]
    hist = [{"fecha": d, "valor_total": 1000 + (500 if i == 200 else i), "precio_cuota": 1 + (i % 50) / 100, "cuotas_circ": 1000, "trm": 4000} for i, d in enumerate(days)]
    mov = [{"fecha": days[0], "persona": "Ana", "tipo": "aporte", "monto": 1000, "precio_cuota_dia": 1, "cuotas": 1000, "monto_cop": 4_000_000, "trm_dia": 4000}]
    log = [{"fecha": days[0], "nombre": "Ana", "accion": "agregar"}]
    r = build_resumen(hist, mov, log, 4000)
    for series in (*r["series"].values(), r["participantes"][0]["serie_ganancia"]):
        assert len(series) == SPARKLINE_MAX_POINTS
    assert r["series"]["precio_cuota"][0] == hist[0]["precio_cuota"] and r["series"]["precio_cuota"][-1] == hist[-1]["precio_cuota"]
    assert max(r["series"]["ganancia"]) == 500


@pytest.mark.team
def test_the_return_has_the_sign_of_the_gain_after_leaving_and_coming_back(client):
    def post(path, body):
        assert client.post(path, headers=ADMIN, json=body).status_code == 201

    post("/api/movimiento", aporte(fecha="2026-01-10T00:00", monto=100, trm_dia=4000, fondo={"valor_total": 100, "trm": 4000}))
    post("/api/fondo", {"fecha": "2026-01-11T00:00", "valor_total": 200, "trm": 4000})
    post("/api/movimiento", {
        **retiro(fecha="2026-01-12T00:00", monto=200, fondo={"valor_total": 0, "trm": 4000}), "retiro_total": True,
    })
    post("/api/movimiento", aporte(fecha="2026-01-13T00:00", monto=100, trm_dia=4000, fondo={"valor_total": 100, "trm": 4000}))
    post("/api/fondo", {"fecha": "2026-01-14T00:00", "valor_total": 50, "trm": 4000})

    resumen = client.get("/api/resumen").json()
    person = resumen["participantes"][0]
    panel = client.get("/api/participantes/Ana").json()["lados"]
    assert resumen["ganancia"] == pytest.approx(50)
    assert resumen["ganancia_pct"] == pytest.approx(50 / 200 * 100)
    assert person["ganancia_monto"] == pytest.approx(50)
    assert person["ganancia_pct"] == pytest.approx(25)
    assert panel[0]["ganancia"] == pytest.approx(50)
    assert panel[0]["ganancia_pct"] == pytest.approx(25)
    assert panel[1]["ganancia_pct"] == pytest.approx(25)


@pytest.mark.team
def test_cents_that_add_up_to_the_value_are_not_a_loss(client):
    for index, monto in enumerate((10.1, 20.2, 0.3)):
        valor = round(sum((10.1, 20.2, 0.3)[: index + 1]), 2)
        client.post("/api/movimiento", headers=ADMIN, json=aporte(
            persona="Ana", fecha=f"2026-01-1{index}T00:00", monto=monto, trm_dia=4000, fondo={"valor_total": valor, "trm": 4000},
        ))

    resumen = client.get("/api/resumen").json()
    ana = client.get("/api/participantes/Ana").json()["lados"][0]

    assert resumen["ganancia"] == 0 and resumen["ganancia_pct"] == 0
    assert ana["ganancia"] == 0 and ana["ganancia_pct"] == 0
    assert ana["etiqueta_ganancia"] == "Va ganando"


def test_movements_without_any_valuation_show_no_return_and_warn():
    movs = [{
        "fecha": "2026-01-01", "persona": "Ana", "tipo": "aporte", "monto": 100, "precio_cuota_dia": 1,
        "cuotas": 100, "monto_cop": 400000, "trm_dia": 4000,
    }]
    log = [{"fecha": "2026-01-01", "nombre": "Ana", "accion": "agregar"}]
    resumen = build_resumen([], movs, log, None)
    assert (resumen["ganancia_pct"], resumen["ganancia_cop_pct"]) == (0.0, 0.0)
    assert [(p["ganancia_pct"], p["ganancia_cop_pct"]) for p in resumen["participantes"]] == [(0.0, 0.0)]
