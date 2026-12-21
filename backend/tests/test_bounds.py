import pytest

from app.domain import MAX_COP, MAX_CUOTAS, MAX_USD, DomainError, calcular_movimiento, calcular_valuacion, cop_del_movimiento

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
    client.post("/api/movimiento", json=aporte(fecha="2026-01-09T00:00"), headers=ADMIN)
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
        calcular_valuacion(1, MAX_CUOTAS * 10)


@pytest.mark.parametrize("sheet,row,column", [
    ("movimientos", ["2026-01-01", "Ana", "aporte", 1e13, 1, 1, 4000, 4000], "monto"),
    ("movimientos", ["2026-01-01", "Ana", "aporte", 1, 1, 1e16, 4000, 4000], "cuotas"),
    ("movimientos", ["2026-01-01", "Ana", "retiro", 1, 1, -(MAX_CUOTAS * 10), 0, 0], "cuotas"),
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


@pytest.mark.parametrize("literal", ["Infinity", "-Infinity", "NaN"])
@pytest.mark.parametrize("path,field", [
    ("/api/fondo", "valor_total"), ("/api/movimiento/preview", "monto"), ("/api/movimiento", "monto"),
])
def test_a_non_finite_number_in_the_body_is_rejected_and_stores_nothing(client, path, field, literal):
    body = '{"persona": "Ana", "tipo": "aporte", "valor_total": 100, "monto": 1, "trm_dia": 4000, "fondo": {"valor_total": 100}}'
    body = body.replace(f'"{field}": 1' if field == "monto" else '"valor_total": 100', f'"{field}": {literal}', 1)

    r = client.post(path, content=body, headers={**ADMIN, "Content-Type": "application/json"})

    assert r.status_code == 422
    assert db_rows("movimientos") == [] and db_rows("historial_fondo") == []


@pytest.mark.parametrize("path", ["/api/resumen", "/api/grafica/hero", "/api/participantes/Ana"])
@pytest.mark.parametrize("literal", ["inf", "nan", "0", "-5"])
def test_a_non_finite_or_non_positive_rate_in_a_read_is_a_422(client, path, literal):
    assert client.get(f"{path}?trm={literal}").status_code == 422


def test_the_import_accepts_values_exactly_at_the_cap(client):
    row = ["2026-01-01", "Ana", "aporte", MAX_USD, 1, MAX_CUOTAS, MAX_COP, 4000]
    history = ["2026-01-01", MAX_USD, MAX_USD, MAX_CUOTAS, 4000]

    r = import_sheets(client, {"movimientos": [MOV_HEADER, row], "historial_fondo": [HIST_HEADER, history]})

    assert r.status_code == 200


def test_a_valuation_with_exactly_the_maximum_shares_is_accepted():
    assert calcular_valuacion(1, MAX_CUOTAS).cuotas_circ == MAX_CUOTAS


def test_a_derived_cop_above_the_cap_is_rejected_and_the_export_still_restores(client):
    r = client.post("/api/movimiento", json=aporte(monto=MAX_USD, monto_cop=0, trm_dia=1_000_000_000, fondo={"valor_total": MAX_USD, "trm": 4000}), headers=ADMIN)
    assert r.status_code == 400
    assert r.json()["detail"].startswith("Monto en COP: debe ser menor o igual a")
    assert_nothing_saved()


def test_a_tiny_amount_cannot_derive_an_infinite_rate(client):
    body = {"monto": 5e-324, "monto_cop": 1e16, "trm": 4000}
    assert client.post("/api/movimiento/conversion", json=body).status_code == 422
    r = client.post("/api/movimiento", json=aporte(monto=5e-324, monto_cop=1, trm_dia=0), headers=ADMIN)
    assert r.status_code == 422 and "mayor o igual a 0,01" in r.json()["detail"]
    assert_nothing_saved()


def test_a_derived_rate_above_the_cap_is_rejected_by_the_domain():
    with pytest.raises(DomainError, match="TRM del día: debe ser menor o igual a"):
        cop_del_movimiento("aporte", 0.01, 1e10, 0, 4000)


def test_a_lone_surrogate_in_a_name_never_answers_500(client):
    json_headers = {**ADMIN, "content-type": "application/json"}
    bodies = {
        "/api/movimiento/preview": '{"persona":"\\ud800","tipo":"aporte","monto":10,"valor_total":10}',
        "/api/participante": '{"fecha":"2026-01-01","nombre":"\\ud800","accion":"agregar"}',
    }
    for path, body in bodies.items():
        r = client.post(path, content=body.encode(), headers=json_headers)
        assert r.status_code < 500, path


def test_a_derived_share_price_above_the_cap_is_rejected_like_the_import_would(client):
    with pytest.raises(DomainError, match="Precio de la cuota: debe ser menor o igual"):
        calcular_valuacion(1e9, 2e-5)
    with pytest.raises(DomainError, match="Precio de la cuota del día"):
        calcular_movimiento("aporte", 1, 1e12, 2e-6)
    with pytest.raises(DomainError, match="Precio de la cuota: debe ser menor o igual"):
        calcular_movimiento("retiro", 1, 1e12, 2e-6 + 1e-6, cuotas_retiro_total=1e-6 + 1e-9)
