import pytest

from .helpers import ADMIN, aporte, db_rows, insert_raw_movement

NO_SHARES = "No hay cuotas en circulación — registra primero un aporte"

pytestmark = pytest.mark.team


def post_fondo(client, valor, fecha="2026-02-01"):
    return client.post("/api/fondo", headers=ADMIN, json={"fecha": fecha, "valor_total": valor, "trm": 4000})


def history(client):
    return db_rows("historial_fondo")


def test_valuation_prices_share_as_value_over_outstanding_shares(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=1000, fondo={"valor_total": 1000, "trm": 4000}))

    assert post_fondo(client, 1200).status_code == 201

    row = history(client)[-1]
    assert row["precio_cuota"] == pytest.approx(1.2)
    assert row["cuotas_circ"] == 1000


def test_valuation_with_history_and_no_shares_is_rejected_and_stores_nothing(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte())
    client.post("/api/movimiento", headers=ADMIN, json=aporte(
        tipo="retiro", monto_cop=0, retiro_total=True, fondo={"valor_total": 0, "trm": 4000},
    ))
    before = history(client)

    r = post_fondo(client, 50)

    assert r.status_code == 400
    assert r.json()["detail"] == NO_SHARES
    assert history(client) == before


@pytest.mark.parametrize("residue", [2e-13, 1e-6])
def test_shares_at_or_below_tolerance_count_as_empty_fund(client, residue):
    insert_raw_movement(residue)

    r = post_fondo(client, 50)

    assert r.status_code == 400
    assert r.json()["detail"] == NO_SHARES
    assert len(history(client)) == 1


def test_shares_just_above_tolerance_still_count_as_outstanding(client):
    insert_raw_movement(1.0000001e-6)

    assert post_fondo(client, 50).status_code == 201

    assert history(client)[-1]["cuotas_circ"] == pytest.approx(1.0000001e-6)


def test_a_worthless_fund_with_shares_records_a_zero_price(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=1000, fondo={"valor_total": 1000, "trm": 4000}))

    assert post_fondo(client, 0).status_code == 201

    assert history(client)[-1]["precio_cuota"] == 0


def test_a_negative_value_is_a_validation_error_not_a_domain_error(client):
    r = post_fondo(client, -1)

    assert r.status_code == 422
    assert r.json()["detail"] == "Valor del fondo: debe ser mayor o igual a 0"
    assert history(client) == []


def test_fondo_rejects_non_finite_values(client):
    body = (
        '{"fecha":"2026-01-10T00:00","valor_total":Infinity,"trm":3300}'
    )
    r = client.post("/api/fondo", content=body,
                    headers={**ADMIN, "Content-Type": "application/json"})
    assert r.status_code == 422


def test_a_valuation_with_no_shares_is_rejected_even_without_history(client):
    r = client.post("/api/fondo", headers=ADMIN, json={"valor_total": 1000, "trm": 4000})

    assert r.status_code == 400
    assert r.json()["detail"] == NO_SHARES
    assert db_rows("historial_fondo") == []


def test_the_fund_preview_without_shares_explains_why(client):
    r = client.get("/api/fondo/preview?valor_total=1000")

    assert r.status_code == 400
    assert r.json()["detail"] == NO_SHARES


def test_the_first_contribution_creates_the_first_valuation_without_a_warning(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=500, fondo={"valor_total": 500, "trm": 4000}))

    assert client.get("/api/all").json()["avisos"] == []
    assert db_rows("historial_fondo")[0]["cuotas_circ"] == 500
