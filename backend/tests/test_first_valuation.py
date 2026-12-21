import pytest

from .helpers import ADMIN, aporte, db_rows

pytestmark = pytest.mark.team

NO_SHARES = "No hay cuotas en circulación — registra primero un aporte"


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
