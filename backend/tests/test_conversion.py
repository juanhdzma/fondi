import pytest

from app.domain import DomainError, cop_del_movimiento

from .helpers import ADMIN, aporte, db_rows

pytestmark = pytest.mark.team


@pytest.mark.parametrize("monto_cop,trm_dia,expected", [
    (400000, 0, (400000, 4000)),
    (0, 4000, (400000, 4000)),
    (400000, 4000, (400000, 4000)),
    (400300, 4000, (400300, 4000)),
])
def test_an_aporte_derives_whichever_of_cop_and_rate_is_missing(monto_cop, trm_dia, expected):
    assert cop_del_movimiento("aporte", 100, monto_cop, trm_dia, 4200) == expected


@pytest.mark.parametrize("monto_cop,trm_dia", [(400000, 3900), (400000, 4100), (500000, 4000), (380000, 4000)])
def test_an_aporte_with_both_figures_must_agree_with_the_usd_amount(monto_cop, trm_dia):
    with pytest.raises(DomainError, match="no son coherentes"):
        cop_del_movimiento("aporte", 100, monto_cop, trm_dia, 4200)


@pytest.mark.parametrize("sent", [{"monto_cop": 400000, "trm_dia": 0}, {"monto_cop": 0, "trm_dia": 4000}])
def test_posting_an_aporte_stores_both_figures_whichever_one_was_sent(client, sent):
    r = client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=100, **sent))
    assert r.status_code == 201
    row = db_rows("movimientos")[0]
    assert (row["monto_cop"], row["trm_dia"]) == (400000, 4000)


def conversion(client, **body):
    return client.post("/api/movimiento/conversion", json={"monto": 100, **body})


def test_conversion_preview_derives_the_rate_from_the_cop_paid(client):
    r = conversion(client, monto_cop=400000, trm=4000)
    assert r.json() == {"monto_cop": 400000, "trm_aplicada": 4000, "aviso": None}


def test_conversion_preview_derives_the_cop_from_the_rate(client):
    assert conversion(client, trm_dia=4100, trm=4000).json() == {"monto_cop": 410000, "trm_aplicada": 4100, "aviso": None}


def test_conversion_preview_without_figures_is_empty(client):
    assert conversion(client, trm=4000).json() == {"monto_cop": 0, "trm_aplicada": 0, "aviso": None}


@pytest.mark.parametrize("rate,expected", [
    (5000, "Confirma: 25% por encima de la TRM de hoy; se guardará esta tasa."),
    (3000, "Confirma: 25% por debajo de la TRM de hoy; se guardará esta tasa."),
])
def test_conversion_preview_warns_beyond_the_threshold_and_names_the_side(client, rate, expected):
    assert conversion(client, trm_dia=rate, trm=4000).json()["aviso"] == expected


def test_conversion_preview_stays_quiet_at_exactly_the_threshold(client):
    assert conversion(client, trm_dia=4600.0, trm=4000).json()["aviso"] is None
    assert conversion(client, trm_dia=4600.01, trm=4000).json()["aviso"] is not None


def test_conversion_preview_falls_back_to_the_last_saved_rate_and_never_warns_without_one(client):
    assert conversion(client, trm_dia=9000).json()["aviso"] is None
    client.post("/api/movimiento", headers=ADMIN, json=aporte(fondo={"valor_total": 100, "trm": 4000}))
    assert "por encima" in conversion(client, trm_dia=9000).json()["aviso"]


@pytest.mark.parametrize("omitted", [("monto_cop", "trm_dia"), ("monto_cop",), ("trm_dia",)])
def test_an_aporte_without_conversion_figures_is_rejected_and_stores_nothing(client, omitted):
    body = {key: value for key, value in aporte().items() if key not in omitted}
    if len(omitted) == 1:
        body[{"monto_cop": "trm_dia", "trm_dia": "monto_cop"}[omitted[0]]] = 0

    r = client.post("/api/movimiento", headers=ADMIN, json=body)

    assert r.status_code == 422
    assert r.json()["detail"] == "Un aporte necesita el monto en COP o la TRM aplicada, mayor que 0"
    assert db_rows("movimientos") == []


@pytest.mark.parametrize("monto,monto_cop,trm_dia,expected", [(100, 330000, 0, 3300), (100, 0, 3300, 3300), (100, 0, 0, None)])
def test_the_rate_of_a_contribution_is_the_typed_one_else_the_one_its_cop_implies(monto, monto_cop, trm_dia, expected):
    from app.domain import aporte_rate, cop_del_movimiento

    assert aporte_rate(monto, monto_cop, trm_dia) == expected
    if expected:
        assert cop_del_movimiento("aporte", monto, monto_cop, trm_dia, 1.0) == (monto * expected, expected)
