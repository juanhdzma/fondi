import pytest

from tests.helpers import ADMIN, aporte, retiro

pytestmark = pytest.mark.team


def preview(client, **over):
    body = {"persona": "Ana", "tipo": "aporte", "monto": 100, "valor_total": 100, "retiro_total": False, **over}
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
    stored = [m for m in client.get("/api/all").json()["movimientos"] if m["fecha"] == "2026-01-12T00:00"][0]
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
    body = preview(client, tipo="retiro", monto=120, valor_total=0, retiro_total=True).json()
    assert body["cuotas"] == -100 and body["cuotas_nuevas"] == 0 and body["fondo_huerfano"] is True


def test_rejects_unknown_or_inactive_people_and_bad_input(client):
    assert preview(client, persona="Nadie").status_code == 400
    assert preview(client, monto=0).status_code == 422
    assert preview(client, retiro_total=True).status_code == 422
    assert preview(client, tipo="otro").status_code == 422


def test_preview_is_public_and_writes_nothing(client):
    assert preview(client).status_code == 200
    assert client.get("/api/all").json()["movimientos"] == []


def test_fund_preview_first_record_and_changes(client):
    first = client.get("/api/fondo/preview?valor_total=500").json()
    assert first == {"precio_cuota": 1, "cambio_pct": 0.0, "primer_registro": True}
    client.post("/api/movimiento", headers=ADMIN, json=aporte())
    later = client.get("/api/fondo/preview?valor_total=110").json()
    assert later["precio_cuota"] == pytest.approx(1.1) and later["cambio_pct"] == pytest.approx(10) and later["primer_registro"] is False


def test_fund_preview_needs_shares_once_there_is_history(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte())
    client.post("/api/movimiento", headers=ADMIN, json=retiro(monto=100, retiro_total=True, fondo={"valor_total": 0, "trm": 3300}))
    r = client.get("/api/fondo/preview?valor_total=50")
    assert r.status_code == 400 and "No hay cuotas" in r.json()["detail"]
    assert client.get("/api/fondo/preview?valor_total=0").status_code == 422


def test_all_carries_the_deduped_history_and_the_fund_block(client):
    empty = client.get("/api/all").json()
    assert empty["fondo"] == {"ultima": None, "cuotas_circ": 0, "precio_cuota": 1}
    client.post("/api/movimiento", headers=ADMIN, json=aporte(fecha="2026-01-10T09:00"))
    client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-01-10T18:00", "valor_total": 130, "trm": 3300})
    client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-01-09T10:00", "valor_total": 90, "trm": 3300})
    body = client.get("/api/all").json()
    assert [h["fecha"][:10] for h in body["historial"]] == ["2026-01-09", "2026-01-10"]
    assert body["historial"][-1]["valor_total"] == 130
    assert body["fondo"]["ultima"]["valor_total"] == 130
    assert body["fondo"]["cuotas_circ"] == 100 and body["fondo"]["precio_cuota"] == pytest.approx(1.3)
    assert [r["valor"] for r in body["meta"]["rangos_hero"]] == ["1W", "2W", "1M", "3M", "6M", "1A", "todo"]
