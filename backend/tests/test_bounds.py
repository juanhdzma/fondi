import pytest

from app.domain import MAX_COP, MAX_CUOTAS, MAX_USD, DomainError, calcular_movimiento, calcular_valuacion

from .helpers import ADMIN, HIST_HEADER, MOV_HEADER, aporte, assert_rechazado, db_rows, import_sheets

pytestmark = pytest.mark.team


def assert_nothing_saved():
    assert db_rows("movimientos") == [] and db_rows("historial_fondo") == []


@pytest.mark.parametrize("field,value", [("monto", MAX_USD * 10), ("monto", 1e308), ("monto_cop", MAX_COP * 10)])
def test_amounts_above_the_cap_are_rejected_and_the_reads_keep_working(client, field, value):
    r = client.post("/api/movimiento", json=aporte(**{field: value}), headers=ADMIN)
    assert r.status_code == 422 and "menor o igual" in r.json()["detail"]
    assert_nothing_saved()
    assert client.get("/api/all").status_code == 200


def test_the_valuation_above_the_cap_is_rejected(client):
    body = {"fecha": "2026-01-10T00:00", "valor_total": MAX_USD * 10, "trm": 3300}
    assert client.post("/api/fondo", json=body, headers=ADMIN).status_code == 422
    assert client.get(f"/api/fondo/preview?valor_total={MAX_USD * 10}").status_code == 422


@pytest.mark.parametrize("field", ["trm_dia"])
def test_the_rate_cap_is_exact(client, field):
    ok = client.post("/api/movimiento/conversion", json={"monto": 1, field: 1_000_000_000})
    over = client.post("/api/movimiento/conversion", json={"monto": 1, field: 1_000_000_001})
    assert (ok.status_code, over.status_code) == (200, 422)


def test_the_valuation_rate_cap_is_exact(client):
    body = {"fecha": "2026-01-10T00:00", "valor_total": 100}
    assert client.post("/api/fondo", json={**body, "trm": 1_000_000_000}, headers=ADMIN).status_code == 201
    assert client.post("/api/fondo", json={**body, "trm": 1_000_000_001}, headers=ADMIN).status_code == 422


def test_the_largest_allowed_amount_is_still_accepted(client):
    r = client.post("/api/movimiento", json=aporte(monto=MAX_USD, monto_cop=MAX_COP, trm_dia=0, fondo={"valor_total": MAX_USD, "trm": 3300}), headers=ADMIN)
    assert r.status_code == 201
    assert client.get("/api/all").status_code == 200 and client.get("/api/resumen").status_code == 200


def test_a_movement_whose_shares_overflow_the_cap_is_rejected_before_saving(client):
    client.post("/api/movimiento", json=aporte(), headers=ADMIN)
    r = client.post(
        "/api/movimiento",
        json=aporte(persona="Beto", fecha="2026-01-11T00:00", monto=1, fondo={"valor_total": 1.000000000000001, "trm": 3300}),
        headers=ADMIN,
    )
    assert r.status_code == 400 and "fuera del rango" in r.json()["detail"]
    assert client.get("/api/all").status_code == 200


def test_domain_rejects_shares_beyond_the_cap():
    with pytest.raises(DomainError, match="fuera del rango"):
        calcular_movimiento("aporte", 1, 1.000000000000001, 100)
    with pytest.raises(DomainError, match="fuera del rango"):
        calcular_valuacion(MAX_CUOTAS * 10, 0, False)


@pytest.mark.parametrize("sheet,row,column", [
    ("movimientos", ["2026-01-01", "Ana", "aporte", 1e13, 1, 1, 4000, 4000], "monto"),
    ("movimientos", ["2026-01-01", "Ana", "aporte", 1, 1, 1e16, 4000, 4000], "cuotas"),
    ("movimientos", ["2026-01-01", "Ana", "aporte", 1, 1, 1, 1e17, 4000], "monto_cop"),
    ("historial_fondo", ["2026-01-01", 1e13, 1, 1, 4000], "valor_total"),
    ("historial_fondo", ["2026-01-01", 1, 1, 1e16, 4000], "cuotas_circ"),
])
def test_the_import_applies_the_same_caps(client, sheet, row, column):
    header = MOV_HEADER if sheet == "movimientos" else HIST_HEADER
    assert_rechazado(client, {sheet: [header, row]}, f"'{column}' debe ser")
    assert_nothing_saved()


def test_the_import_accepts_negative_shares_within_the_cap(client):
    row = ["2026-01-01", "Ana", "retiro", 1, 1, -1, 0, 0]
    assert import_sheets(client, {"movimientos": [MOV_HEADER, row]}).status_code == 200
