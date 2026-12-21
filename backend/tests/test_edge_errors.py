import pytest
from fastapi.testclient import TestClient

from app.main import create_app

from .helpers import ADMIN

pytestmark = pytest.mark.team

SECURITY = ("content-security-policy", "x-content-type-options", "x-frame-options", "referrer-policy", "permissions-policy")


def assert_json_spanish_with_security_headers(r, status, detail):
    assert r.status_code == status
    assert r.headers["content-type"].startswith("application/json")
    assert r.json() == {"detail": detail}
    assert all(name in r.headers for name in SECURITY)


def test_a_body_that_is_not_valid_utf8_answers_in_spanish(client):
    r = client.post("/api/participante", headers={**ADMIN, "Content-Type": "application/json"}, content=b'{"nombre": "\xff\xfe"}')

    assert_json_spanish_with_security_headers(r, 400, "No se pudo leer el cuerpo de la solicitud")


@pytest.mark.parametrize("body", [
    b"not multipart at all",
    b"".join(b'--x\r\nContent-Disposition: form-data; name="f%d"\r\n\r\nv\r\n' % n for n in range(1100)) + b"--x--\r\n",
])
def test_a_broken_or_oversized_multipart_answers_in_spanish(client, body):
    r = client.post("/api/import", headers={**ADMIN, "Content-Type": "multipart/form-data; boundary=x"}, content=body)

    assert_json_spanish_with_security_headers(r, 400, "No se pudo leer el archivo enviado; revisa que sea un .xlsx")


def test_a_host_outside_the_list_answers_json_with_the_security_headers(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "h.db"))
    monkeypatch.setenv("ALLOWED_HOSTS", "fondi.lan")
    with TestClient(create_app()) as c:
        assert_json_spanish_with_security_headers(c.get("/api/export", headers={"Host": "attacker.example"}), 400, "Host no permitido")


def test_a_disallowed_cors_origin_answers_json_with_the_security_headers(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "o.db"))
    monkeypatch.setenv("ALLOWED_ORIGINS", "https://fondi.lan")
    with TestClient(create_app()) as c:
        r = c.options("/api/movimiento", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})
        assert_json_spanish_with_security_headers(r, 400, "Origen no permitido")


@pytest.mark.parametrize("host", ["FONDI.lan", "fondi.lan.", "Fondi.LAN:8080", "LOCALHOST", "[::1]:8000"])
def test_hosts_are_compared_without_case_port_brackets_or_trailing_dot(tmp_path, monkeypatch, host):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "h.db"))
    monkeypatch.setenv("ALLOWED_HOSTS", "Fondi.LAN,[::1]")
    with TestClient(create_app()) as c:
        assert c.get("/api/health", headers={"Host": host}).status_code == 200


def test_a_trailing_slash_is_not_redirected_with_the_incoming_host(client):
    r = client.get("/api/health/", follow_redirects=False)

    assert_json_spanish_with_security_headers(r, 404, "No encontrado")


@pytest.mark.parametrize("host", ["user@fondi.lan", "evil.com\\@fondi.lan", "fondi.lan/evil"])
def test_a_host_with_userinfo_or_separators_is_refused(tmp_path, monkeypatch, host):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "h.db"))
    monkeypatch.setenv("ALLOWED_HOSTS", "fondi.lan")
    with TestClient(create_app()) as c:
        assert c.get("/api/health", headers={"Host": host}).status_code == 400


def test_the_ipv6_loopback_is_always_allowed_for_the_healthcheck(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "h.db"))
    monkeypatch.setenv("ALLOWED_HOSTS", "fondi.lan")
    with TestClient(create_app()) as c:
        assert c.get("/api/health", headers={"Host": "[::1]:8000"}).status_code == 200
