import json
from datetime import date
from pathlib import Path

import pytest

from app import periods
from app.db import get_conn, insert_row
from app.movements_view import build_vista
from app.participants import build_panel, build_participantes


PUBLIC_POINT_FIELDS = set(periods.PUBLIC_POINT_FIELDS)
REMOVED_ROW_FIELDS = ("saldo_pct", "monto_cop", "trm_dia")


def _drop_removed_fields(node):
    if isinstance(node, dict):
        return {k: _drop_removed_fields(v) for k, v in node.items() if k not in REMOVED_ROW_FIELDS}
    if isinstance(node, list):
        return [_drop_removed_fields(v) for v in node]
    return node


def _newest_first_on_ties(expected):
    for group in expected.get("grupos", []):
        items = group["items"]
        for item in items:
            item.pop("monto", None)
        runs = {}
        for item in items:
            runs.setdefault(item["fecha"], []).append(item)
        group["items"] = [item for fecha in dict.fromkeys(i["fecha"] for i in items) for item in reversed(runs[fecha])]
    return expected


CASES = json.loads((Path(__file__).parent / "fixtures" / "participants-cases.json").read_text())
for _case in CASES:
    _case["expected"] = _drop_removed_fields(_case["expected"])
    for _panel in _case["expected"]["paneles"].values():
        for _unread in ("aportes", "desde", "ultimo_retiro", "cuotas"):
            _panel.pop(_unread, None)
        _panel["periodos"] = {g: [{k: v for k, v in p.items() if k in PUBLIC_POINT_FIELDS} for p in points] for g, points in _panel["periodos"].items()}
    for _entry in _case["expected"]["vistas"]:
        _newest_first_on_ties(_entry["expected"])
IDS = [c["name"] for c in CASES]
from .helpers import ADMIN, aporte, assert_same, with_ids


def _vista(case, query):
    people = build_participantes(case["historial"], case["movimientos"], case["participantes"])
    result = build_vista(
        with_ids(case["movimientos"]), case["participantes"], people, date.fromisoformat(case["hoy"]),
        persona=query.get("persona", ""), tipo=query.get("tipo", "all"), q=query.get("q", ""),
        periodo=query.get("periodo", "todo"),
    )
    return {**result, "participantes": [p["nombre"] for p in result["participantes"]]}


def _seed(case):
    with get_conn() as conn:
        for row in case["historial"]:
            insert_row(conn, "historial_fondo", row)
        for row in case["movimientos"]:
            insert_row(conn, "movimientos", row)
        for row in case["participantes"]:
            insert_row(conn, "participantes_config", row)


@pytest.mark.parametrize("case", CASES, ids=IDS)
def test_participantes_match_the_reference_cases(case):
    actual = build_participantes(case["historial"], case["movimientos"], case["participantes"])
    assert_same(actual, case["expected"]["participantes"])


@pytest.mark.parametrize("case", CASES, ids=IDS)
def test_vistas_match_the_reference_cases(case):
    for entry in case["expected"]["vistas"]:
        assert_same(_vista(case, entry["query"]), entry["expected"], str(entry["query"]))


@pytest.mark.parametrize("case", CASES, ids=IDS)
def test_paneles_match_the_reference_cases(case):
    for name, expected in case["expected"]["paneles"].items():
        actual = build_panel(
            name, case["historial"], case["movimientos"], case["participantes"], case["trm"], date.fromisoformat(case["hoy"]),
        )
        assert_same(actual, expected, name)


@pytest.mark.parametrize("case", [c for c in CASES if c["movimientos"] == sorted(c["movimientos"], key=lambda m: m["fecha"])], ids=lambda c: c["name"])
def test_endpoints_match_the_reference_cases(client, case, today):
    today(case["hoy"])
    _seed(case)
    trm = f"&trm={case['trm']}" if case["trm"] else ""
    assert_same(client.get("/api/participantes").json(), case["expected"]["participantes"])
    for entry in case["expected"]["vistas"]:
        query = "&".join(f"{k}={v}" for k, v in entry["query"].items())
        body = client.get(f"/api/movimientos/vista?{query}").json()
        assert_same({**body, "participantes": [p["nombre"] for p in body["participantes"]]}, entry["expected"])
    for name, expected in case["expected"]["paneles"].items():
        r = client.get(f"/api/participantes/{name}?{trm.lstrip("&")}")
        assert r.status_code == 200
        assert_same(r.json(), expected, name)


def test_vista_rejects_unknown_filters_in_spanish(client):
    assert client.get("/api/movimientos/vista?tipo=otro").json()["detail"] == "Tipo: debe ser uno de estos valores: aporte, retiro"
    detail = client.get("/api/movimientos/vista?periodo=2d").json()["detail"]
    assert detail == "Período: debe ser uno de estos valores: todo, 30d, 3m, 6m, 1a"


def test_panel_of_an_unknown_participant_is_404(client):
    r = client.get("/api/participantes/Nadie")
    assert r.status_code == 404
    assert r.json()["detail"] == "Nadie no es un participante conocido"


def test_panel_accepts_names_with_slashes_and_accents(client):
    client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-01", "nombre": "Ana/Ñu", "accion": "agregar"})
    r = client.get("/api/participantes/Ana%2F%C3%91u")
    assert r.status_code == 200
    assert r.json()["nombre"] == "Ana/Ñu"
    assert r.json()["estado"] == "nuevo"


@pytest.mark.team
def test_the_current_period_uses_the_live_rate_like_the_cop_side_of_the_panel(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=100, trm_dia=4000, fecha="2026-01-10T00:00", fondo={"valor_total": 100, "trm": 4000}))
    client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-01-11T00:00", "valor_total": 120, "trm": 4000})

    panel = client.get("/api/participantes/Ana?trm=4400").json()

    assert panel["lados"][1]["ganancia"] == pytest.approx(120 * 4400 - 100 * 4000)
    assert panel["periodos"]["month"][-1]["periodo_cop"] == pytest.approx(panel["lados"][1]["ganancia"])


@pytest.mark.team
def test_the_total_withdrawal_offered_for_dust_shares_is_one_the_write_accepts(client):
    from .helpers import insert_raw_movement

    insert_raw_movement(0.001)
    offered = next(p for p in client.get("/api/participantes").json() if p["nombre"] == "Ana")["retiro_total"]
    assert offered["monto"] == 0.01

    body = {"persona": "Ana", "tipo": "retiro", "monto": offered["monto"], "valor_total": offered["valor_total_despues"], "retiro_total": True}
    assert client.post("/api/movimiento/preview", json=body).status_code == 200


@pytest.mark.team
def test_dust_shares_do_not_decide_the_position_of_closed_people(client):
    with get_conn() as conn:
        for name, dust in (("Ana", -4e-14), ("Beto", 5e-14)):
            insert_row(conn, "movimientos", {
                "fecha": "2026-01-10", "persona": name, "tipo": "aporte", "monto": 1, "precio_cuota_dia": 1,
                "cuotas": dust, "monto_cop": 4000, "trm_dia": 4000,
            })
    position = {p["nombre"]: p["posicion"] for p in client.get("/api/participantes").json()}

    assert position["Ana"] < position["Beto"]
