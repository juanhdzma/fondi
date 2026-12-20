import pytest

from .helpers import ADMIN, aporte, retiro

JSON = {**ADMIN, "Content-Type": "application/json"}

pytestmark = pytest.mark.team


@pytest.mark.parametrize("body,expected", [
    (aporte(monto_cop=0, trm_dia=0), "Un aporte necesita el monto en COP o la TRM aplicada, mayor que 0"),
    (aporte(retiro_total=True), "Retiro total solo aplica a un retiro"),
    (aporte(tipo="regalo"), "Tipo: debe ser uno de estos valores: aporte, retiro"),
    ({**aporte(), "cuotas": 5}, "Campo no permitido: cuotas"),
    ({**aporte(), "fondo": {"valor_total": 1, "trm": 1, "extra": 1}}, "Campo no permitido: extra"),
])
def test_movimiento_validation_errors_are_readable_spanish(client, body, expected):
    r = client.post("/api/movimiento", headers=ADMIN, json=body)

    assert r.status_code == 422
    assert r.json()["detail"] == expected


def test_a_retiro_total_on_an_aporte_does_not_mention_internal_field_names(client):
    r = client.post("/api/movimiento", headers=ADMIN, json=aporte(retiro_total=True))

    assert "retiro_total" not in r.json()["detail"]


def test_unknown_participant_action_lists_the_options(client):
    r = client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-01", "nombre": "Ana", "accion": "borrar"})

    assert r.json()["detail"] == "Acción: debe ser uno de estos valores: agregar, quitar, ocultar, mostrar"


@pytest.mark.parametrize("content", ["{", "no es json"])
def test_a_malformed_body_says_the_json_is_invalid_without_an_index(client, content):
    r = client.post("/api/movimiento", headers=JSON, content=content)

    assert r.status_code == 422
    assert r.json()["detail"] == "El cuerpo no es un JSON válido"


def test_an_empty_body_says_the_body_is_required(client):
    r = client.post("/api/movimiento", headers=JSON, content="")

    assert r.status_code == 422
    assert r.json()["detail"] == "El cuerpo es obligatorio"


def test_a_body_that_is_not_an_object_is_a_422_in_spanish(client):
    r = client.post("/api/movimiento", headers=JSON, content="[1, 2]")

    assert r.status_code == 422
    assert r.json()["detail"] == "El cuerpo debe ser un objeto JSON"


def test_unknown_route_is_404_in_spanish(client):
    r = client.get("/api/no-existe")

    assert r.status_code == 404
    assert r.json() == {"detail": "No encontrado"}


def test_wrong_method_is_405_in_spanish_and_keeps_the_allow_header(client):
    r = client.get("/api/movimiento")

    assert r.status_code == 405
    assert r.json() == {"detail": "Método no permitido"}
    assert r.headers["allow"] == "POST"


def test_errors_with_their_own_message_are_not_overwritten(client):
    r = client.post("/api/auth/verify")

    assert (r.status_code, r.json()) == (401, {"detail": "Clave incorrecta"})


def test_domain_errors_are_a_400_with_their_message(client):
    r = client.post("/api/movimiento", headers=ADMIN, json=retiro())

    assert r.status_code == 400
    assert r.json()["detail"] == "Ana tiene 0.0000 cuotas y el retiro pide 100.0000"


def test_domain_error_without_an_available_rate_is_a_400(client):
    r = client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-01-01", "valor_total": 10})

    assert r.status_code == 400
    assert r.json() == {"detail": "No hay una TRM disponible; ingresa una"}


def test_an_invalid_xlsx_is_a_400_with_its_message(client):
    r = client.post("/api/import", headers=ADMIN, files={"file": ("a.xlsx", b"nada")})

    assert r.status_code == 400
    assert r.json() == {"detail": "Archivo xlsx inválido"}


def test_the_domain_error_inside_a_pydantic_validator_stays_a_422(client):
    r = client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-01", "nombre": "  ", "accion": "agregar"})

    assert r.status_code == 422
    assert r.json()["detail"] == "Nombre: no puede estar vacío"
