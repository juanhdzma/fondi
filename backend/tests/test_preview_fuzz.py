import pytest

from app.db import get_conn, insert_row

EXTREME = [5e-324, 1e-300, 1e-9, 0.01, 1, 1e6, 1e12]


def seed(valor_total, price, trm):
    with get_conn() as conn:
        insert_row(conn, "participantes_config", {"fecha": "2026-01-01T00:00", "nombre": "Ana", "accion": "agregar"})
        insert_row(conn, "movimientos", {
            "fecha": "2026-01-02T00:00", "persona": "Ana", "tipo": "aporte", "monto": 100, "precio_cuota_dia": 1,
            "cuotas": 100, "monto_cop": 330000, "trm_dia": 3300,
        })
        insert_row(conn, "historial_fondo", {
            "fecha": "2026-01-02T00:00", "valor_total": valor_total, "precio_cuota": price, "cuotas_circ": 100, "trm": trm,
        })


@pytest.mark.parametrize("stored", [(1e-300, 1e-302, 3300), (100, 1, 5e-324), (100, 1, 1e-300), (1e12, 1e10, 1e9)])
@pytest.mark.parametrize("value", EXTREME)
def test_previews_never_answer_500_with_extreme_stored_or_typed_values(client, stored, value):
    seed(*stored)

    responses = [
        client.get("/api/fondo/preview", params={"valor_total": value}),
        client.post("/api/movimiento/conversion", json={"monto": 100, "monto_cop": 0, "trm_dia": value}),
        client.post("/api/movimiento/conversion", json={"monto": max(value, 0.01), "monto_cop": 0, "trm_dia": 3300}),
        client.post("/api/movimiento/preview", json={
            "persona": "Ana", "tipo": "aporte", "monto": max(value, 0.01), "valor_total": value, "trm_dia": 3300,
        }),
        client.post("/api/movimiento/preview", json={
            "persona": "Ana", "tipo": "retiro", "monto": 0.01, "valor_total": value, "trm": value,
        }),
    ]

    assert [r.status_code for r in responses if r.status_code >= 500] == []
    assert all(isinstance(r.json().get("detail", ""), str) for r in responses)


def test_a_first_contribution_preview_without_any_rate_asks_for_one_like_the_write(client):
    with get_conn() as conn:
        insert_row(conn, "participantes_config", {"fecha": "2026-01-01T00:00", "nombre": "Ana", "accion": "agregar"})

    preview = client.post("/api/movimiento/preview", json={"persona": "Ana", "tipo": "aporte", "monto": 100, "valor_total": 100})

    assert preview.status_code == 400
    assert preview.json()["detail"] == "No hay una TRM disponible; ingresa una"
