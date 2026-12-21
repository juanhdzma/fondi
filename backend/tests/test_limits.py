import asyncio

import pytest

from app import config
from app.limits import BodySizeLimit

from .helpers import ADMIN, XLSX, aporte, import_sheets

MAX_BODY = config.JSON_BODY_MAX_BYTES
MAX_IMPORT_BODY = config.MAX_IMPORT_BYTES + config.REQUEST_BODY_MARGIN_BYTES
JSON_HEADERS = {"Content-Type": "application/json"}

pytestmark = pytest.mark.team


def test_large_body_with_content_length_is_rejected_before_auth(client):
    r = client.post("/api/movimiento", content=b"x" * (MAX_BODY + 1), headers=JSON_HEADERS)

    assert r.status_code == 413
    assert r.json()["detail"] == "La solicitud es demasiado grande"


def test_a_body_of_exactly_the_limit_is_read_by_the_app(client):
    r = client.post("/api/movimiento", content=b"x" * MAX_BODY, headers=JSON_HEADERS)

    assert r.status_code == 422
    assert r.json()["detail"] == "El cuerpo no es un JSON válido"


def test_chunked_body_over_the_limit_is_cut_off(client):
    def chunks():
        for _ in range(2):
            yield b"x" * MAX_BODY

    assert client.post("/api/movimiento", content=chunks(), headers=JSON_HEADERS).status_code == 413


def test_chunked_body_of_exactly_the_limit_is_not_cut_off(client):
    def chunks():
        yield b"x" * MAX_BODY

    assert client.post("/api/movimiento", content=chunks(), headers=JSON_HEADERS).status_code == 422


def test_a_normal_body_reaches_authentication(client):
    assert client.post("/api/movimiento", json=aporte()).status_code == 401


def test_a_non_numeric_content_length_does_not_break_the_middleware():
    reached = []

    async def app(scope, receive, send):
        reached.append(True)

    async def receive():
        return {"type": "http.disconnect"}

    async def send(message):
        raise AssertionError("no debía responder")

    scope = {"type": "http", "headers": [(b"content-length", b"abc")]}
    asyncio.run(BodySizeLimit(app, max_bytes=1000)(scope, receive, send))
    assert reached


@pytest.mark.parametrize("declared,rejected", [(b"1000", False), (b"1001", True)])
def test_declared_content_length_is_compared_without_reading_the_body(declared, rejected):
    sent, reached = [], []

    async def app(scope, receive, send):
        reached.append(True)

    async def receive():
        raise AssertionError("no debía leer el body")

    async def send(message):
        sent.append(message)

    scope = {"type": "http", "headers": [(b"content-length", declared)]}
    asyncio.run(BodySizeLimit(app, max_bytes=1000)(scope, receive, send))
    assert (sent[0]["status"] == 413 and not reached) if rejected else (reached and not sent)


def test_import_under_the_limit_still_works(client):
    r = import_sheets(client, {"participantes_config": [["fecha", "nombre", "accion"], ["2026-01-10", "Ana", "agregar"]]})
    assert r.status_code == 200


def test_import_file_of_exactly_the_limit_is_read_and_one_byte_more_is_413(client):
    def post(size):
        return client.post("/api/import", headers=ADMIN, files={"file": ("d.xlsx", b"x" * size, XLSX)})

    assert post(config.MAX_IMPORT_BYTES).status_code == 400
    r = post(config.MAX_IMPORT_BYTES + 1)
    assert r.status_code == 413
    assert r.json()["detail"] == "El archivo supera el máximo de 5 MB"


def test_a_rejected_body_stops_the_app_from_reading_and_answers_once():
    received, sent, handled = [], [], []

    async def app(scope, receive, send):
        handled.append(1)
        while (await receive())["type"] == "http.request":
            pass

    async def run():
        chunks = iter([{"type": "http.request", "body": b"x" * 6, "more_body": True}] * 3)

        async def receive():
            received.append(1)
            return next(chunks, {"type": "http.disconnect"})

        async def send(message):
            sent.append(message["type"])

        await BodySizeLimit(app, max_bytes=10)({"type": "http", "headers": [], "method": "POST", "path": "/"}, receive, send)

    asyncio.run(run())
    assert sent.count("http.response.start") == 1
    assert len(received) <= 3


def test_json_endpoints_cap_the_body_at_64_kb_but_the_import_keeps_its_own_limit(client):
    assert client.post("/api/fondo", content=b"x" * (MAX_BODY + 1), headers=JSON_HEADERS).status_code == 413

    r = client.post("/api/import", content=b"x" * (MAX_BODY + 1), headers=ADMIN)

    assert r.status_code != 413
    assert MAX_IMPORT_BODY > MAX_BODY


def test_import_checks_the_key_before_reading_the_upload(client, monkeypatch):
    calls = []

    async def spying_form(self, *args, **kwargs):
        calls.append(1)
        raise AssertionError("the upload must not be read before require_admin")

    monkeypatch.setattr("starlette.requests.Request.form", spying_form)

    r = client.post("/api/import", headers={"X-Admin-Key": "wrong"}, files={"file": ("a.xlsx", b"x" * 2_000_000, XLSX)})

    assert r.status_code == 401
    assert calls == []


def test_import_without_a_file_answers_422_in_spanish(client):
    r = client.post("/api/import", headers=ADMIN, data={"other": "x"})

    assert r.status_code == 422
    assert r.json()["detail"] == "Archivo: es obligatorio"
