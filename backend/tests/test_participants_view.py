import json
from datetime import date
from pathlib import Path

import pytest

from app.db import get_conn, insert_historial, insert_movimiento, insert_participante
from app.movements_view import build_vista
from app.participants import build_panel, build_participantes

from .test_resumen import assert_same

CASES = json.loads((Path(__file__).parent / "fixtures" / "participants-cases.json").read_text())
IDS = [c["name"] for c in CASES]


def _vista(case, query):
    people = build_participantes(case["historial"], case["movimientos"], case["participantes"])
    result = build_vista(
        case["movimientos"], case["participantes"], people, date.fromisoformat(case["hoy"]),
        persona=query.get("persona", ""), tipo=query.get("tipo", "all"), q=query.get("q", ""),
        periodo=query.get("periodo", "todo"),
    )
    return {**result, "participantes": [p["nombre"] for p in result["participantes"]]}


def _seed(case):
    with get_conn() as conn:
        for row in case["historial"]:
            insert_historial(conn, row)
        for row in case["movimientos"]:
            insert_movimiento(conn, row)
        for row in case["participantes"]:
            insert_participante(conn, row)


@pytest.mark.parametrize("case", CASES, ids=IDS)
def test_participantes_match_the_frontend_formulas(case):
    actual = build_participantes(case["historial"], case["movimientos"], case["participantes"])
    assert_same(actual, case["expected"]["participantes"])


@pytest.mark.parametrize("case", CASES, ids=IDS)
def test_vistas_match_the_frontend_formulas(case):
    for entry in case["expected"]["vistas"]:
        assert_same(_vista(case, entry["query"]), entry["expected"], str(entry["query"]))


@pytest.mark.parametrize("case", CASES, ids=IDS)
def test_paneles_match_the_frontend_formulas(case):
    for name, expected in case["expected"]["paneles"].items():
        actual = build_panel(
            name, case["historial"], case["movimientos"], case["participantes"], case["trm"], date.fromisoformat(case["hoy"]),
        )
        assert_same(actual, expected, name)


@pytest.mark.parametrize("case", [c for c in CASES if c["movimientos"] == sorted(c["movimientos"], key=lambda m: m["fecha"])], ids=lambda c: c["name"])
def test_endpoints_match_the_frontend_formulas(client, case):
    _seed(case)
    trm = f"&trm={case['trm']}" if case["trm"] else ""
    assert_same(client.get("/api/participantes").json(), case["expected"]["participantes"])
    for entry in case["expected"]["vistas"]:
        query = "&".join(f"{k}={v}" for k, v in entry["query"].items())
        body = client.get(f"/api/movimientos/vista?hoy={case['hoy']}&{query}").json()
        assert_same({**body, "participantes": [p["nombre"] for p in body["participantes"]]}, entry["expected"])
    for name, expected in case["expected"]["paneles"].items():
        r = client.get(f"/api/participantes/{name}?hoy={case['hoy']}{trm}")
        assert r.status_code == 200
        assert_same(r.json(), expected, name)


def test_vista_rejects_unknown_filters_in_spanish(client):
    assert client.get("/api/movimientos/vista?tipo=otro").json()["detail"] == "debe ser uno de estos valores: aporte, retiro"
    detail = client.get("/api/movimientos/vista?periodo=2d").json()["detail"]
    assert detail == "debe ser uno de estos valores: todo, 30d, 3m, 6m, 1a"
    assert client.get("/api/movimientos/vista?hoy=ayer").status_code == 422


def test_panel_of_an_unknown_participant_is_404(client):
    r = client.get("/api/participantes/Nadie")
    assert r.status_code == 404
    assert r.json()["detail"] == "Nadie no es un participante conocido"


def test_panel_accepts_names_with_slashes_and_accents(client):
    client.post("/api/participante", headers={"X-Admin-Key": "s3cret"}, json={"fecha": "2026-01-01", "nombre": "Ana/Ñu", "accion": "agregar"})
    r = client.get("/api/participantes/Ana%2F%C3%91u")
    assert r.status_code == 200
    assert r.json()["nombre"] == "Ana/Ñu"
    assert r.json()["estado"] == "nuevo"
