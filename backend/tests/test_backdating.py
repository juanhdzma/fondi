import pytest

from app.db import get_conn, insert_row

from .helpers import ADMIN, aporte, db_rows

pytestmark = pytest.mark.team

EARLIER = "La fecha no puede ser anterior a"


def seed(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(fecha="2026-02-01T09:00", monto=100))
    client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-03-01T09:00", "valor_total": 200, "trm": 4000})


def test_a_movement_dated_before_the_latest_valuation_is_rejected_and_stores_nothing(client):
    seed(client)
    before = (db_rows("movimientos"), db_rows("historial_fondo"))

    r = client.post("/api/movimiento", headers=ADMIN, json=aporte(
        persona="Beto", fecha="2026-02-15T09:00", monto=100, fondo={"valor_total": 300, "trm": 4000},
    ))

    assert r.status_code == 400
    assert r.json()["detail"].startswith(EARLIER)
    assert (db_rows("movimientos"), db_rows("historial_fondo")) == before
    assert client.get("/api/all").json()["avisos"] == []


def test_a_valuation_dated_before_the_latest_one_is_rejected(client):
    seed(client)

    r = client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-02-20T09:00", "valor_total": 150, "trm": 4000})

    assert r.status_code == 400
    assert r.json()["detail"].startswith(EARLIER)


@pytest.mark.parametrize("fecha", ["2026-03-01T09:00", "2026-03-01T09:01", "2026-03-02"])
def test_the_same_instant_or_a_later_one_is_accepted(client, fecha):
    seed(client)

    r = client.post("/api/fondo", headers=ADMIN, json={"fecha": fecha, "valor_total": 210, "trm": 4000})

    assert r.status_code == 201


@pytest.mark.parametrize("fecha", ["2026-03-01T08:59", "2026-03-01", "2026-02-28"])
@pytest.mark.parametrize("path, body", [
    ("/api/fondo", {"valor_total": 210, "trm": 4000}),
    ("/api/movimiento", None),
])
def test_an_earlier_time_the_same_day_is_rejected_and_stores_nothing(client, fecha, path, body):
    seed(client)
    before = (db_rows("movimientos"), db_rows("historial_fondo"))
    payload = {"fecha": fecha, **body} if body else aporte(persona="Beto", fecha=fecha, fondo={"valor_total": 300, "trm": 4000})

    r = client.post(path, headers=ADMIN, json=payload)

    assert r.status_code == 400
    assert r.json()["detail"].startswith(EARLIER)
    assert (db_rows("movimientos"), db_rows("historial_fondo")) == before


def test_minutes_before_the_seconds_of_the_latest_are_rejected(client):
    client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-03-01T09:00:30", "valor_total": 200, "trm": 4000})
    client.post("/api/movimiento", headers=ADMIN, json=aporte(fecha="2026-03-01T09:01", monto=100))

    r = client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-03-01T09:00", "valor_total": 210, "trm": 4000})

    assert r.status_code == 400


def test_hide_then_show_on_the_same_day_cannot_be_ordered_backwards(client):
    client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-05T10:00", "nombre": "Nuevo", "accion": "agregar"})
    client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-05T10:00", "nombre": "Nuevo", "accion": "ocultar"})

    r = client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-05", "nombre": "Nuevo", "accion": "mostrar"})

    assert r.status_code == 400


def test_a_movement_cannot_predate_the_participant_entry(client):
    client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-03-01T09:00", "nombre": "Nuevo", "accion": "agregar"})

    r = client.post("/api/movimiento", headers=ADMIN, json=aporte(persona="Nuevo", fecha="2026-02-15T09:00"))

    assert r.status_code == 400
    assert r.json()["detail"].startswith(EARLIER)
    assert "Nuevo" in r.json()["detail"]
    assert db_rows("movimientos") == []


def test_a_participant_action_dated_before_their_last_entry_is_rejected(client):
    client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-05T00:00", "nombre": "Nuevo", "accion": "agregar"})
    client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-10T00:00", "nombre": "Nuevo", "accion": "ocultar"})

    r = client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-07T00:00", "nombre": "nuevo", "accion": "quitar"})

    assert r.status_code == 400
    assert r.json()["detail"].startswith(EARLIER)
    assert [r["accion"] for r in db_rows("participantes_config") if r["nombre"] == "Nuevo"] == ["agregar", "ocultar"]


def test_a_participant_action_may_predate_other_peoples_entries(client):
    client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-10T00:00", "nombre": "Uno", "accion": "agregar"})

    r = client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-05T00:00", "nombre": "Dos", "accion": "agregar"})

    assert r.status_code == 201


def test_the_movement_preview_rejects_an_earlier_date_like_the_write_and_stores_nothing(client):
    seed(client)
    before = (db_rows("movimientos"), db_rows("historial_fondo"))
    body = {"persona": "Beto", "tipo": "aporte", "monto": 100, "valor_total": 300, "trm": 4000}

    early = client.post("/api/movimiento/preview", json={**body, "fecha": "2026-02-15T09:00"})
    ok = client.post("/api/movimiento/preview", json={**body, "fecha": "2026-03-01T09:00"})
    undated = client.post("/api/movimiento/preview", json=body)

    assert early.status_code == 400 and early.json()["detail"].startswith(EARLIER)
    assert ok.status_code == 200 and undated.status_code == 200
    assert (db_rows("movimientos"), db_rows("historial_fondo")) == before


def test_the_same_instant_with_and_without_zero_seconds_is_not_before_itself(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(fecha="2026-01-05T10:00:00", monto=100))

    r = client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-01-05T10:00", "valor_total": 120, "trm": 4000})

    assert r.status_code == 201
    assert [row["fecha"] for row in db_rows("historial_fondo")] == ["2026-01-05T10:00", "2026-01-05T10:00"]


def test_the_rejected_date_is_shown_like_the_rest_of_the_messages(client):
    seed(client)

    r = client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-02-20T09:00", "valor_total": 150, "trm": 4000})

    assert r.json()["detail"] == "La fecha no puede ser anterior a la última valuación (1 mar, 09:00)"


@pytest.mark.parametrize("accion", ["quitar", "ocultar", "mostrar"])
def test_a_participant_action_cannot_predate_their_last_movement(client, accion):
    seed(client)
    before = len(db_rows("participantes_config"))

    r = client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-15T09:00", "nombre": "Ana", "accion": accion})

    assert r.status_code == 400
    assert r.json()["detail"] == "La fecha no puede ser anterior al último movimiento de Ana (1 feb, 09:00)"
    assert len(db_rows("participantes_config")) == before


def test_a_later_movement_than_the_last_valuation_also_raises_the_floor(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(fecha="2026-03-01T09:00", monto=100))
    with get_conn() as conn:
        insert_row(conn, "movimientos", {
            "fecha": "2026-03-05T09:00", "persona": "Ana", "tipo": "aporte", "monto": 1, "precio_cuota_dia": 1,
            "cuotas": 1, "monto_cop": 4000, "trm_dia": 4000,
        })

    r = client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-03-03T09:00", "valor_total": 200, "trm": 4000})

    assert r.status_code == 400
    assert r.json()["detail"] == "La fecha no puede ser anterior al último movimiento (5 mar, 09:00)"
    assert client.get("/api/all").json()["fondo"]["fecha_minima"] == "2026-03-05T09:00"


def test_a_participant_action_before_the_last_movement_is_rejected_whatever_the_capitalization_or_accents(client):
    with get_conn() as conn:
        insert_row(conn, "participantes_config", {"fecha": "2026-01-01T00:00", "nombre": "Ángel", "accion": "agregar"})
        insert_row(conn, "movimientos", {
            "fecha": "2026-03-05T09:00", "persona": "ÁNGEL", "tipo": "aporte", "monto": 1, "precio_cuota_dia": 1,
            "cuotas": 1, "monto_cop": 4000, "trm_dia": 4000,
        })

    r = client.post("/api/participante", headers=ADMIN, json={"nombre": "Ángel", "accion": "quitar", "fecha": "2026-03-01T09:00"})

    assert r.status_code == 400
    assert r.json()["detail"].startswith("La fecha no puede ser anterior al último movimiento de Ángel")


@pytest.mark.parametrize("first", ["2026-01-02T00:00", "2026-01-02"])
@pytest.mark.parametrize("second", ["2026-01-02T00:00", "2026-01-02"])
def test_midnight_and_a_date_only_value_are_the_same_instant(client, first, second):
    r1 = client.post("/api/movimiento", headers=ADMIN, json=aporte(fecha=first, monto=100))
    r2 = client.post("/api/fondo", headers=ADMIN, json={"fecha": second, "valor_total": 100, "trm": 4000})

    assert (r1.status_code, r2.status_code) == (201, 201)
    assert {row["fecha"] for row in db_rows("movimientos") + db_rows("historial_fondo")} == {"2026-01-02"}


def test_a_legacy_row_stored_with_midnight_does_not_reject_a_date_only_write_of_the_same_day(client):
    with get_conn() as conn:
        insert_row(conn, "historial_fondo", {
            "fecha": "2026-01-02T00:00", "valor_total": 100, "precio_cuota": 1, "cuotas_circ": 100, "trm": 4000,
        })
        insert_row(conn, "movimientos", {
            "fecha": "2026-01-02T00:00", "persona": "Ana", "tipo": "aporte", "monto": 100, "precio_cuota_dia": 1,
            "cuotas": 100, "monto_cop": 330000, "trm_dia": 3300,
        })

    r = client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-01-02", "valor_total": 110, "trm": 4000})

    assert r.status_code == 201
