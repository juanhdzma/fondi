import pytest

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


@pytest.mark.parametrize("fecha", ["2026-03-01T09:00", "2026-03-01T09:01", "2026-03-02", "2026-03-01"])
def test_the_same_instant_or_a_later_one_is_accepted(client, fecha):
    seed(client)

    r = client.post("/api/fondo", headers=ADMIN, json={"fecha": fecha, "valor_total": 210, "trm": 4000})

    assert r.status_code == 201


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
