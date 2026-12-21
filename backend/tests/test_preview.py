import pytest

from app.db import get_conn, insert_row

from .helpers import ADMIN, aporte, db_all, db_rows, insert_raw_movement, retiro

pytestmark = pytest.mark.team


def preview(client, **over):
    body = {"persona": "Ana", "tipo": "aporte", "monto": 100, "valor_total": 100, "retiro_total": False, "trm": 3300, **over}
    return client.post("/api/movimiento/preview", json=body)


def seed(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=100, fondo={"valor_total": 100, "trm": 3300}))
    client.post("/api/movimiento", headers=ADMIN, json=aporte(
        persona="Beto", fecha="2026-01-11T00:00", monto=100, fondo={"valor_total": 220, "trm": 3300},
    ))


def test_first_contribution_prices_the_share_at_one(client):
    body = preview(client).json()
    assert body["cuotas"] == 100 and body["precio_antes"] == 1 and body["precio_despues"] == 1
    assert body["participacion_antes_pct"] == 0 and body["participacion_despues_pct"] == 100


def test_preview_matches_what_the_post_stores(client):
    seed(client)
    body = preview(client, persona="Ana", monto=50, valor_total=270).json()
    r = client.post("/api/movimiento", headers=ADMIN, json=aporte(
        persona="Ana", fecha="2026-01-12T00:00", monto=50, fondo={"valor_total": 270, "trm": 3300},
    ))
    assert r.status_code == 201
    stored = [m for m in db_rows("movimientos") if m["fecha"] == "2026-01-12"][0]
    assert stored["cuotas"] == pytest.approx(body["cuotas"])
    assert stored["precio_cuota_dia"] == pytest.approx(body["precio_antes"])


def test_reports_the_change_against_the_current_price(client):
    seed(client)
    body = preview(client, monto=10, valor_total=330).json()
    assert body["cambio_precio_pct"] == pytest.approx((body["precio_despues"] - 1.2) / 1.2 * 100)


def test_withdrawal_above_the_balance_uses_the_backend_message(client):
    seed(client)
    r = preview(client, tipo="retiro", monto=500, valor_total=0)
    assert r.status_code == 400
    assert "tiene" in r.json()["detail"] and "cuotas y el retiro pide" in r.json()["detail"]


def test_total_withdrawal_burns_the_exact_shares_and_flags_an_empty_fund(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte())
    body = preview(client, tipo="retiro", monto=105, valor_total=0, retiro_total=True).json()
    assert body["cuotas"] == -100 and "cuotas_nuevas" not in body
    assert body["aviso"] == "No queda nadie con cuotas: los US$ 0,00 del fondo los toma el próximo aporte."
    assert body["nota"] == "Se retiran sus 100,0000 cuotas. Saldo estimado: US$ 100,00; pon lo que recibió de verdad."


def test_rejects_unknown_or_inactive_people_and_bad_input(client):
    assert preview(client, persona="Nadie").status_code == 400
    assert preview(client, monto=0).status_code == 422
    assert preview(client, retiro_total=True).status_code == 422
    assert preview(client, tipo="otro").status_code == 422


def test_preview_is_public_and_writes_nothing(client):
    assert preview(client).status_code == 200
    assert db_rows("movimientos") == []


def test_fund_preview_prices_the_share_and_reports_the_change(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte())
    later = client.get("/api/fondo/preview?valor_total=110").json()
    assert later == {"precio_cuota": pytest.approx(1.1), "cambio_pct": pytest.approx(10), "aviso": None}


@pytest.mark.parametrize("value,expected", [
    (150, None), (50.01 * 2, None),
    (151, "Confirma: la cuota sube 51% de un solo golpe; el valor no se puede corregir después."),
    (40, "Confirma: la cuota baja 60% de un solo golpe; el valor no se puede corregir después."),
])
def test_fund_preview_warns_when_the_share_price_moves_more_than_half(client, value, expected):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=100, fondo={"valor_total": 100, "trm": 3300}))

    assert client.get(f"/api/fondo/preview?valor_total={value}").json()["aviso"] == expected


def test_fund_preview_needs_shares_once_there_is_history(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte())
    client.post("/api/movimiento", headers=ADMIN, json=retiro(monto=100, retiro_total=True, fondo={"valor_total": 0, "trm": 3300}))
    r = client.get("/api/fondo/preview?valor_total=50")
    assert r.status_code == 400 and "No hay cuotas" in r.json()["detail"]
    assert client.get("/api/fondo/preview?valor_total=-1").status_code == 422


def test_all_carries_the_last_valuation_the_meta_and_no_raw_tables(client):
    assert client.get("/api/all").json()["fondo"] == {"ultima": None, "fecha_minima": None, "frescura": None}
    client.post("/api/movimiento", headers=ADMIN, json=aporte(fecha="2026-01-10T09:00"))
    client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-01-10T18:00", "valor_total": 130, "trm": 3300})
    client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-01-11T10:00", "valor_total": 90, "trm": 3300})
    assert [h["fecha"][:10] for h in db_all()["historial"]] == ["2026-01-10", "2026-01-11"]
    body = client.get("/api/all").json()
    assert set(body) == {"ahora", "fondo", "meta", "avisos", "participantes_resumen"}
    assert body["fondo"]["ultima"] == {"valor_total": 90}
    assert body["fondo"]["fecha_minima"] == "2026-01-11T10:00"
    assert [r["valor"] for r in body["meta"]["rangos_hero"]] == ["1W", "2W", "1M", "3M", "6M", "1A", "todo"]


def test_a_partial_withdrawal_that_empties_the_fund_is_not_flagged_as_orphan(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=100, fondo={"valor_total": 100, "trm": 3300}))
    body = preview(client, tipo="retiro", monto=100, valor_total=0, retiro_total=False).json()
    assert (body["aviso"], body["nota"]) == (None, None)
    assert preview(client, tipo="retiro", monto=100, valor_total=0, retiro_total=True).json()["aviso"] is not None


def test_a_worthless_fund_previews_a_zero_change_instead_of_dividing_by_zero(client):
    insert_raw_movement(100)
    with get_conn() as conn:
        insert_row(conn, "historial_fondo", {"fecha": "2026-01-11T00:00", "valor_total": 0, "precio_cuota": 0, "cuotas_circ": 100, "trm": 4000})
    r = client.get("/api/fondo/preview?valor_total=5")
    assert (r.status_code, r.json()["cambio_pct"]) == (200, 0.0)


def test_a_negative_balance_counts_as_no_share_of_the_fund(client):
    insert_raw_movement(-5, persona="Ana")
    insert_raw_movement(100, persona="Beto")
    r = preview(client, persona="Ana", monto=10, valor_total=200)
    assert (r.status_code, r.json().get("participacion_antes_pct")) == (200, 0), r.text


def test_preview_rejects_what_the_post_rejects_without_a_rate(client):
    body = preview(client, trm=None, tipo="retiro", valor_total=0)
    posted = client.post("/api/movimiento", headers=ADMIN, json=retiro(monto=100, fondo={"valor_total": 0}))
    assert (body.status_code, body.json()) == (posted.status_code, posted.json()) == (400, {"detail": "No hay una TRM disponible; ingresa una"})


@pytest.mark.parametrize("rate", [{"trm_dia": 3300}, {"monto_cop": 330000}])
def test_a_first_contribution_without_a_browser_rate_uses_the_rate_the_admin_typed_for_it(client, rate):
    body = preview(client, trm=None, **rate)
    posted = client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=100, fondo={"valor_total": 100}, monto_cop=rate.get("monto_cop", 0), trm_dia=rate.get("trm_dia", 0)))
    assert (body.status_code, posted.status_code) == (200, 201)
    assert db_rows("historial_fondo")[0]["trm"] == 3300
    assert db_rows("movimientos")[0]["trm_dia"] == 3300


def test_preview_and_post_agree_on_every_rejected_withdrawal(client):
    seed(client)
    cases = [
        dict(persona="Ana", tipo="retiro", monto=500, valor_total=100),
        dict(persona="Ana", tipo="retiro", monto=10, valor_total=1e13),
        dict(persona="Zoe", tipo="aporte", monto=10, valor_total=300),
    ]
    for case in cases:
        previewed = preview(client, **case)
        posted = client.post("/api/movimiento", headers=ADMIN, json={
            **aporte(fecha="2026-01-12T00:00"), **{k: v for k, v in case.items() if k != "valor_total"}, "fondo": {"valor_total": case["valor_total"], "trm": 3300},
        })
        assert previewed.status_code == posted.status_code != 201
        assert previewed.json() == posted.json()


def test_the_retiro_total_note_prices_shares_at_the_current_price(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=100, fondo={"valor_total": 100, "trm": 3300}))
    client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-01-11T00:00", "valor_total": 125, "trm": 3300})
    body = preview(client, tipo="retiro", monto=125, valor_total=0, retiro_total=True).json()
    assert body["nota"] == "Se retiran sus 100,0000 cuotas. Saldo estimado: US$ 125,00; pon lo que recibió de verdad."


@pytest.mark.parametrize("rate,text", [(4800, "20%"), (3200, "20%")])
def test_the_rate_warning_names_the_deviation_and_its_direction(client, rate, text):
    body = client.post("/api/movimiento/conversion", json={"monto": 100, "trm_dia": rate, "trm": 4000}).json()
    assert text in body["aviso"] and ("por encima" in body["aviso"]) == (rate > 4000)


def test_a_cop_amount_below_one_still_counts_as_a_conversion(client):
    body = client.post("/api/movimiento/conversion", json={"monto": 0.01, "monto_cop": 0.5, "trm": 4000}).json()
    assert body["monto_cop"] == 0.5 and body["trm_aplicada"] > 0


@pytest.mark.parametrize("monto,status", [(100, 200), (109, 200), (111, 400), (89, 400), (500, 400)])
def test_a_total_withdrawal_must_pay_close_to_what_the_shares_are_worth(client, monto, status):
    client.post("/api/movimiento", headers=ADMIN, json=aporte())

    preview_status = preview(client, tipo="retiro", monto=monto, valor_total=0, retiro_total=True)
    write = client.post("/api/movimiento", headers=ADMIN, json=retiro(retiro_total=True, monto=monto))

    assert (preview_status.status_code, write.status_code) == (status, 201 if status == 200 else 400)
    if status == 400:
        assert write.json()["detail"].startswith("Sus cuotas valen cerca de US$ 100,00 al precio actual")
