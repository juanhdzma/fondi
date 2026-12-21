import pytest

import app.writes as writes
from app.db import fetch_all

from .helpers import ADMIN, aporte, db_all, db_rows, insert_raw_movement, retiro

pytestmark = pytest.mark.team


def test_movimiento_saves_both_rows(client):
    r = client.post("/api/movimiento", json=aporte(persona="Patico"), headers=ADMIN)
    assert r.status_code == 201

    data = db_all()
    assert [m["persona"] for m in data["movimientos"]] == ["Patico"]
    assert len(data["historial"]) == 1
    assert data["movimientos"][0]["cuotas"] == 100
    assert data["historial"][0]["precio_cuota"] == 1


def test_movimiento_is_atomic_when_the_valuation_insert_fails(client, monkeypatch):
    real_insert = writes.insert_row
    attempts = []

    def failing_insert(conn, table, row):
        if table == "historial_fondo":
            attempts.append(table)
            raise RuntimeError("disk full")
        real_insert(conn, table, row)

    monkeypatch.setattr(writes, "insert_row", failing_insert)
    failed = client.post("/api/movimiento", json=aporte(), headers=ADMIN)

    assert failed.status_code == 500

    assert attempts == ["historial_fondo"]
    assert fetch_all()["movimientos"] == []
    assert fetch_all()["historial_fondo"] == []


def test_movimiento_computes_shares_in_the_backend(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(persona="Patico"))

    r = client.post("/api/movimiento", headers=ADMIN, json=aporte(
        fecha="2026-01-11T00:00", persona="Otro", fondo={"valor_total": 300, "trm": 3300},
    ))
    assert r.status_code == 201

    data = db_all()
    assert data["movimientos"][1]["cuotas"] == 50
    assert data["historial"][1]["precio_cuota"] == 2
    assert data["historial"][1]["cuotas_circ"] == 150


def test_movimiento_with_invalid_fondo_stores_nothing(client):
    r = client.post("/api/movimiento", json=aporte(fondo={"valor_total": -1, "trm": 3300}), headers=ADMIN)
    assert r.status_code == 422

    data = db_all()
    assert data["movimientos"] == []
    assert data["historial"] == []


@pytest.mark.parametrize("campo,valor", [
    ("tipo", "regalo"),
    ("monto", -100),
    ("monto", 0),
    ("fecha", "10/01/2026"),
    ("fecha", "2026-13-45"),
    ("persona", ""),
    ("persona", "x" * 81),
    ("persona", "Ana\nPérez"),
    ("monto_cop", -1),
    ("trm_dia", -1),
    ("fondo", {"valor_total": 100, "trm": -1}),
    ("fondo", {"valor_total": 100, "trm": 0}),
    ("fondo", {"valor_total": -1, "trm": 3300}),
])
def test_movimiento_rejects_invalid_data(client, campo, valor):
    r = client.post("/api/movimiento", json=aporte(**{campo: valor}), headers=ADMIN)
    assert r.status_code == 422
    assert db_rows("movimientos") == []


def test_validation_error_returns_readable_text(client):
    # El front muestra `detail` tal cual en el formulario: con la lista de errores de pydantic
    # el admin veía "[object Object]" y no qué campo estaba mal.
    r = client.post("/api/movimiento", json=aporte(monto=-5), headers=ADMIN)
    assert r.status_code == 422
    assert r.json()["detail"] == "Monto: debe ser mayor o igual a 0,01"


@pytest.mark.parametrize("literal", ["Infinity", "-Infinity", "NaN"])
def test_movimiento_rejects_non_finite_amounts(client, literal):
    # json.loads acepta estos literales, `inf` pasa cualquier gt/ge y `nan` no tiene constraint:
    # se guardaban con 201 y después /api/all no podía serializarse nunca más (500 permanente).
    body = (
        '{"fecha":"2026-01-10T00:00","persona":"Patico","tipo":"aporte","monto":%s,'
        '"monto_cop":330000,"trm_dia":3300,"fondo":{"valor_total":100,"trm":3300}}' % literal
    )
    r = client.post("/api/movimiento", content=body,
                    headers={**ADMIN, "Content-Type": "application/json"})
    assert r.status_code == 422
    assert client.get("/api/all").status_code == 200


def test_movimiento_rejects_client_sent_shares(client):
    body = (
        '{"fecha":"2026-01-10T00:00","persona":"Patico","tipo":"aporte","monto":100,'
        '"cuotas":NaN,"monto_cop":330000,"trm_dia":3300,'
        '"fondo":{"valor_total":100,"trm":3300}}'
    )
    r = client.post("/api/movimiento", content=body,
                    headers={**ADMIN, "Content-Type": "application/json"})
    assert r.status_code == 422
    assert r.json()["detail"] == "Campo no permitido: cuotas"


def test_withdrawal_above_balance_is_rejected(client):
    client.post("/api/movimiento", json=aporte(persona="Patico"), headers=ADMIN)
    client.post("/api/movimiento", json=aporte(persona="Otro", fondo={"valor_total": 200, "trm": 3300}), headers=ADMIN)

    r = client.post("/api/movimiento", json=retiro(persona="Patico", monto=200), headers=ADMIN)
    assert r.status_code == 400
    assert r.json()["detail"] == "Patico tiene 100,0000 cuotas y el retiro pide 200,0000"

    assert len(db_rows("movimientos")) == 2


def test_withdrawing_all_value_without_the_flag_leaves_zero_shares_and_base_price(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte())

    r = client.post("/api/movimiento", headers=ADMIN, json=retiro(fecha="2026-01-11T00:00"))
    assert r.status_code == 201

    data = db_all()
    assert data["movimientos"][-1]["cuotas"] == -100
    assert data["historial"][-1]["cuotas_circ"] == 0
    assert data["historial"][-1]["precio_cuota"] == 1


def _mov(client, fecha, persona, tipo, monto, despues, **extra):
    return client.post("/api/movimiento", headers=ADMIN, json={
        "fecha": fecha, "persona": persona, "tipo": tipo, "monto": monto,
        "monto_cop": monto * 4000 if tipo == "aporte" else 0, "trm_dia": 4000 if tipo == "aporte" else 0,
        "fondo": {"valor_total": despues, "trm": 4000}, **extra,
    })


def _cuotas(client, persona=None):
    movs = db_rows("movimientos")
    return sum(m["cuotas"] for m in movs if persona is None or m["persona"] == persona)


def _fondo_con_ganancia(client):
    _mov(client, "2026-01-01T10:00", "Ana", "aporte", 1000.37, 1000.37)
    client.post("/api/fondo", headers=ADMIN,
                json={"fecha": "2026-02-01T10:00", "valor_total": 1103.91, "trm": 4000})
    _mov(client, "2026-02-02T10:00", "Beto", "aporte", 733.13, 1837.04)


def test_total_withdrawal_burns_exact_shares_with_the_real_amount(client):
    _fondo_con_ganancia(client)
    cuotas_ana = _cuotas(client, "Ana")
    cuotas_beto = _cuotas(client, "Beto")

    r = _mov(client, "2026-03-02T10:00", "Ana", "retiro", 1150.00, 760.50, retiro_total=True)
    assert r.status_code == 201

    data = db_all()
    assert _cuotas(client, "Ana") == 0
    assert data["movimientos"][-1]["precio_cuota_dia"] == pytest.approx(1150.00 / cuotas_ana)
    assert data["historial"][-1]["cuotas_circ"] == pytest.approx(cuotas_beto)
    assert data["historial"][-1]["precio_cuota"] == pytest.approx(760.50 / cuotas_beto)


def test_contribution_into_a_fund_with_float_residue_prices_at_one(client):
    insert_raw_movement(2e-13)

    r = _mov(client, "2026-03-05T10:00", "Ana", "aporte", 500, 500)

    assert r.status_code == 201
    assert db_rows("movimientos")[-1]["precio_cuota_dia"] == 1


def test_total_withdrawal_of_the_last_holder_leaves_the_fund_without_shares(client):
    _mov(client, "2026-01-01T10:00", "Ana", "aporte", 100, 100)

    r = _mov(client, "2026-01-02T10:00", "Ana", "retiro", 99.5, 0.5, retiro_total=True)
    assert r.status_code == 201
    ultimo = db_rows("historial_fondo")[-1]
    assert ultimo["cuotas_circ"] == 0
    assert ultimo["precio_cuota"] == 1


def test_total_withdrawal_is_rejected_without_shares_or_on_an_aporte(client):
    _mov(client, "2026-01-01T10:00", "Ana", "aporte", 100, 100)

    assert _mov(client, "2026-01-02T10:00", "Beto", "retiro", 10, 90, retiro_total=True).status_code == 400
    assert _mov(client, "2026-01-02T10:00", "Ana", "aporte", 10, 110, retiro_total=True).status_code == 422
    assert len(db_rows("movimientos")) == 1


def test_an_aporte_whose_cop_and_rate_disagree_is_rejected_and_nothing_is_saved(client):
    r = client.post("/api/movimiento", json=aporte(monto=100, monto_cop=400000, trm_dia=3900), headers=ADMIN)
    assert r.status_code == 400
    assert "no son coherentes" in r.json()["detail"]
    assert db_rows("movimientos") == [] and db_rows("historial_fondo") == []


@pytest.mark.parametrize("sent,field,expected", [
    ({"monto_cop": 400000, "trm_dia": 0}, "trm_dia", 4000),
    ({"monto_cop": 0, "trm_dia": 4000}, "monto_cop", 400000),
])
def test_a_contribution_with_only_one_side_of_the_conversion_derives_the_other(client, sent, field, expected):
    body = {k: v for k, v in aporte(monto=100).items() if k not in ("monto_cop", "trm_dia")}

    r = client.post("/api/movimiento", headers=ADMIN, json={**body, **sent})

    assert r.status_code == 201
    assert db_rows("movimientos")[0][field] == pytest.approx(expected)


@pytest.mark.parametrize("amount", [0.01, 0.5, 0.99])
def test_amounts_under_one_dollar_preview_and_save_without_a_server_error(client, amount):
    body = aporte(monto=amount, monto_cop=0, trm_dia=4000, fondo={"valor_total": amount, "trm": 4000})

    preview = client.post("/api/movimiento/preview", json={
        "persona": "Ana", "tipo": "aporte", "monto": amount, "valor_total": amount, "trm_dia": 4000,
    })
    saved = client.post("/api/movimiento", headers=ADMIN, json=body)

    assert (preview.status_code, saved.status_code) == (200, 201)
    assert db_rows("movimientos")[0]["cuotas"] == pytest.approx(amount)


def test_a_total_withdrawal_by_someone_without_shares_names_the_real_problem(client):
    r = _mov(client, "2026-01-02T10:00", "Beto", "retiro", 50, 0, retiro_total=True)

    assert r.status_code == 400
    assert r.json()["detail"] == "No tiene cuotas para retirar"


@pytest.mark.parametrize("sent,expected", [
    ({"monto_cop": 400000, "trm_dia": 0}, 4000.0),
    ({"monto_cop": 0, "trm_dia": 4100}, 4100.0),
])
def test_the_first_valuation_takes_its_rate_from_the_contribution_when_the_browser_has_none(client, sent, expected):
    body = aporte(monto=100, fondo={"valor_total": 100}, **sent)

    assert client.post("/api/movimiento", headers=ADMIN, json=body).status_code == 201
    assert db_rows("historial_fondo")[0]["trm"] == expected
    assert db_rows("movimientos")[0]["trm_dia"] == expected


def test_a_first_contribution_with_no_rate_anywhere_asks_for_one(client):
    body = aporte(monto=100, fondo={"valor_total": 100}, monto_cop=0, trm_dia=0)

    r = client.post("/api/movimiento", headers=ADMIN, json=body)

    assert r.status_code == 422 and "Un aporte necesita el monto en COP o la TRM aplicada" in r.json()["detail"]
    assert db_rows("historial_fondo") == []


def test_total_withdrawal_with_a_fund_value_from_before_a_newer_valuation_is_refused(client):
    _mov(client, "2026-01-01T10:00", "Ana", "aporte", 100, 100)
    _mov(client, "2026-01-02T10:00", "Beto", "aporte", 100, 200)
    client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-01-03T10:00", "valor_total": 400, "trm": 4000})

    stale = _mov(client, "2026-01-04T10:00", "Ana", "retiro", 200, 100, retiro_total=True)
    fresh = _mov(client, "2026-01-04T10:00", "Ana", "retiro", 200, 200, retiro_total=True)

    assert stale.status_code == 400 and "registra primero la valuación vigente" in stale.json()["detail"]
    assert fresh.status_code == 201


def test_a_total_withdrawal_whose_amount_is_far_from_shares_times_price_is_refused_and_saves_nothing(client):
    _mov(client, "2026-01-01T10:00", "Ana", "aporte", 100, 100)
    _mov(client, "2026-01-02T10:00", "Beto", "aporte", 100, 200)
    rows_before = len(db_rows("movimientos"))
    body = {"fecha": "2026-01-03T10:00", "persona": "Ana", "tipo": "retiro", "monto": 500, "retiro_total": True,
            "fondo": {"valor_total": 100, "trm": 4000}}

    saved = client.post("/api/movimiento", headers=ADMIN, json=body)
    previewed = client.post("/api/movimiento/preview", json={
        "fecha": body["fecha"], "persona": "Ana", "tipo": "retiro", "monto": 500, "retiro_total": True, "valor_total": 100, "trm": 4000,
    })

    assert saved.status_code == 400 and "Sus cuotas valen cerca de" in saved.json()["detail"]
    assert previewed.status_code == 400 and previewed.json() == saved.json()
    assert len(db_rows("movimientos")) == rows_before
