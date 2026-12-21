import pytest

from app import messages

from .helpers import ADMIN, aporte, db_rows, retiro


@pytest.mark.parametrize("accion", ["agregar", "quitar", "ocultar", "mostrar"])
def test_post_participante_accepts_every_action_and_persists_it(client, accion):
    first = {"fecha": "2026-01-09", "nombre": "Patico", "accion": "agregar"}
    if accion != "agregar":
        client.post("/api/participante", json=first, headers=ADMIN)
    payload = {"fecha": "2026-01-10", "nombre": "Patico", "accion": accion}
    r = client.post("/api/participante", json=payload, headers=ADMIN)
    assert r.status_code == 201

    expected = [payload] if accion == "agregar" else [first, payload]
    assert db_rows("participantes_config") == expected


def test_participante_rejects_unknown_action(client):
    r = client.post("/api/participante", headers=ADMIN,
                    json={"fecha": "2026-01-10T00:00", "nombre": "Patico", "accion": "borrar"})
    assert r.status_code == 422
    assert r.json()["detail"] == "Acción: debe ser uno de estos valores: agregar, quitar, ocultar, mostrar"


def test_participante_rejects_extra_fields(client):
    r = client.post("/api/participante", headers=ADMIN,
                    json={"fecha": "2026-01-01T00:00", "nombre": "Ana", "accion": "agregar", "rol": "x"})
    assert r.status_code == 422
    assert r.json()["detail"] == "Campo no permitido: rol"


def _participante(client, nombre, accion, fecha="2026-01-10T00:00"):
    return client.post("/api/participante", headers=ADMIN, json={"fecha": fecha, "nombre": nombre, "accion": accion})


def _aporte(client, persona, **over):
    return client.post("/api/movimiento", headers=ADMIN, json=aporte(persona=persona, **over))


def test_adding_an_active_name_is_rejected_whatever_its_case(client):
    assert _participante(client, "Ana", "agregar").status_code == 201

    for name in ("Ana", "ana", "ANA"):
        r = _participante(client, name, "agregar")
        assert r.status_code == 400
        assert r.json()["detail"] == "Ya existe el participante Ana"
    assert len(db_rows("participantes_config")) == 1


def test_a_removed_participant_can_be_added_again_with_the_same_spelling_only(client):
    _participante(client, "Ana", "agregar", "2026-01-01T00:00")
    _participante(client, "Ana", "quitar", "2026-01-02T00:00")

    assert _participante(client, "ana", "agregar", "2026-01-03T00:00").json()["detail"] == "Ya existe el participante Ana"
    assert _participante(client, "Ana", "agregar", "2026-01-03T00:00").status_code == 201


def test_other_actions_resolve_the_stored_spelling_and_reject_strangers(client):
    _participante(client, "Ana", "agregar")

    r = _participante(client, "ANA", "ocultar")
    assert r.status_code == 201
    assert r.json()["message"] == "Participante Ana ocultado"
    assert db_rows("participantes_config")[-1]["nombre"] == "Ana"

    r = _participante(client, "Zeta", "ocultar")
    assert r.status_code == 400
    assert r.json()["detail"] == "Zeta no es un participante conocido"
    assert _participante(client, "Zeta", "quitar").json()["detail"] == "Zeta no es un participante activo"


def test_a_movement_needs_an_active_participant_and_keeps_the_stored_spelling(client):
    r = _aporte(client, "Ana")
    assert r.status_code == 400
    assert r.json()["detail"] == "Ana no es un participante activo"
    assert db_rows("movimientos") == []

    _participante(client, "Ana", "agregar", "2026-01-01T00:00")
    assert _aporte(client, "ana").status_code == 201
    assert db_rows("movimientos")[0]["persona"] == "Ana"

    _participante(client, "Beto", "agregar", "2026-01-02T00:00")
    _participante(client, "Beto", "quitar", "2026-01-11T00:00")
    assert _aporte(client, "Beto", fecha="2026-01-12T00:00").json()["detail"] == "Beto no es un participante activo"


def test_a_person_with_open_shares_cannot_be_removed_until_they_withdraw_them(client):
    _participante(client, "Ana", "agregar", "2026-01-01T00:00")
    assert _aporte(client, "Ana").status_code == 201
    before = db_rows("participantes_config")

    r = _participante(client, "Ana", "quitar", "2026-01-20T00:00")

    assert r.status_code == 400
    assert r.json()["detail"] == "Ana todavía tiene 100,0000 cuotas; retíralas antes de quitarlo"
    assert db_rows("participantes_config") == before


def test_a_hidden_participant_still_receives_movements(client):
    _participante(client, "Ana", "agregar", "2026-01-01T00:00")
    _participante(client, "Ana", "ocultar", "2026-01-02T00:00")
    assert _aporte(client, "Ana").status_code == 201


@pytest.mark.parametrize("name", [".", "..", " . . ", "..."])
def test_a_name_made_only_of_dots_is_rejected(client, name):
    r = client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-10T00:00", "nombre": name, "accion": "agregar"})

    assert r.status_code == 422
    assert r.json()["detail"] == f"Nombre: {messages.nombre_solo_puntos()}"
    assert db_rows("participantes_config") == []


def test_wildcard_characters_in_names_never_mix_balances(client):
    for name in ("Ana", "A_a", "%"):
        client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-01T00:00", "nombre": name, "accion": "agregar"})
    client.post("/api/movimiento", headers=ADMIN, json=aporte(persona="Ana", fecha="2026-01-02T00:00", monto=100, fondo={"valor_total": 100, "trm": 4000}))
    client.post("/api/movimiento", headers=ADMIN, json=aporte(persona="A_a", fecha="2026-01-03T00:00", monto=50, fondo={"valor_total": 150, "trm": 4000}))
    client.post("/api/movimiento", headers=ADMIN, json=aporte(persona="%", fecha="2026-01-04T00:00", monto=10, fondo={"valor_total": 160, "trm": 4000}))

    for name, cuotas, left in (("Ana", 100, 60), ("A_a", 50, 10), ("%", 10, 0)):
        r = client.post("/api/movimiento", headers=ADMIN, json=retiro(
            persona=name, fecha="2026-01-05T00:00", monto=cuotas, retiro_total=True, fondo={"valor_total": left, "trm": 4000},
        ))
        assert r.status_code == 201, r.text
        assert db_rows("movimientos")[-1]["cuotas"] == pytest.approx(-cuotas)


@pytest.mark.parametrize("name", ["\u0301", "\u0301\u0302", ". \u0301"])
def test_a_name_made_only_of_combining_marks_is_rejected(client, name):
    r = client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-10T00:00", "nombre": name, "accion": "agregar"})

    assert r.status_code == 422
    assert db_rows("participantes_config") == []


def test_the_unknown_participant_message_does_not_echo_control_characters(client):
    r = client.get("/api/participantes/Ana%00%E2%80%AEX")

    assert r.status_code == 404
    assert r.json()["detail"] == "AnaX no es un participante conocido"
