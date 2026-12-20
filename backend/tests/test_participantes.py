import pytest

from .helpers import ADMIN


@pytest.mark.parametrize("accion", ["agregar", "quitar", "ocultar", "mostrar"])
def test_post_participante_accepts_every_action_and_persists_it(client, accion):
    payload = {"fecha": "2026-01-10T00:00", "nombre": "Patico", "accion": accion}
    r = client.post("/api/participante", json=payload, headers=ADMIN)
    assert r.status_code == 201

    assert client.get("/api/all").json()["participantes_config"] == [payload]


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
