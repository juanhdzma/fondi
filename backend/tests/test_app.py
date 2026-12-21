import pytest
from fastapi.testclient import TestClient

from app.main import create_app


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"ok": True}


def test_health_answers_503_when_the_database_is_unreachable(client, monkeypatch):
    monkeypatch.setenv("DB_PATH", "/nonexistent-dir/fondi.db")
    r = client.get("/api/health")

    assert r.status_code == 503
    assert r.json() == {"detail": "La base de datos no responde"}


def test_all_carries_the_colombian_clock_for_prefilling_dates(client, today):
    today("2026-06-15")
    assert client.get("/api/all").json()["ahora"] == "2026-06-15T12:00"


def test_get_all_empty(client):
    r = client.get("/api/all")
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"ahora", "fondo", "meta", "avisos", "participantes_resumen"}
    assert body["fondo"] == {"ultima": None, "fecha_minima": None, "frescura": None}
    assert body["participantes_resumen"] == "0 activos"
    assert body["avisos"] == []


def test_security_headers_carry_the_exact_policy(client):
    r = client.get("/api/health")
    directives = dict(part.split(" ", 1) for part in r.headers["content-security-policy"].split("; "))
    assert directives == {
        "default-src": "'self'",
        "connect-src": "'self'",
        "img-src": "'self' data:",
        "style-src": "'self' 'unsafe-inline'",
        "script-src": "'self'",
        "base-uri": "'none'",
        "form-action": "'none'",
        "frame-ancestors": "'none'",
    }
    assert r.headers["permissions-policy"] == "camera=(), microphone=(), geolocation=()"
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert r.headers["referrer-policy"] == "no-referrer"


def test_cors_is_closed_by_default(client):
    r = client.options("/api/movimiento", headers={
        "Origin": "http://localhost:8080",
        "Access-Control-Request-Method": "POST",
    })
    assert "access-control-allow-origin" not in r.headers


def test_cors_preflight_allows_the_admin_key_header(client, monkeypatch):
    monkeypatch.setenv("ALLOWED_ORIGINS", "*")
    r = TestClient(create_app()).options("/api/movimiento", headers={
        "Origin": "http://localhost:8080",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "x-admin-key,content-type",
    })
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == "*"
    assert "x-admin-key" in r.headers["access-control-allow-headers"].lower()


def test_static_mount_serves_the_spa_and_leaves_the_api_alone(tmp_path, monkeypatch):
    static = tmp_path / "static"
    static.mkdir()
    (static / "index.html").write_text("<html>fondi spa</html>")
    monkeypatch.setenv("DB_PATH", str(tmp_path / "s.db"))
    monkeypatch.setenv("STATIC_DIR", str(static))

    with TestClient(create_app()) as c:
        home = c.get("/")
        assert home.status_code == 200 and "fondi spa" in home.text
        health = c.get("/api/health")
        assert health.status_code == 200 and health.json() == {"ok": True}


def test_missing_static_dir_does_not_break_the_api(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "s.db"))
    monkeypatch.setenv("STATIC_DIR", str(tmp_path / "nope"))

    with TestClient(create_app()) as c:
        assert c.get("/api/health").status_code == 200
        assert c.get("/").status_code == 404


def test_api_responses_are_never_cached(client):
    assert client.get("/api/health").headers["cache-control"] == "no-store"
    assert "cache-control" not in client.get("/does-not-exist").headers


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_interactive_docs_are_off_unless_enabled(client, monkeypatch, path):
    assert client.get(path).status_code == 404
    monkeypatch.setenv("ENABLE_DOCS", "1")
    assert TestClient(create_app()).get(path).status_code == 200


def test_a_host_outside_the_allowed_list_is_rejected_and_loopback_still_answers(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "h.db"))
    monkeypatch.setenv("ALLOWED_HOSTS", "Fondi.LAN, *.Example.com")
    with TestClient(create_app()) as c:
        assert c.get("/api/health", headers={"Host": "fondi.lan"}).status_code == 200
        assert c.get("/api/health", headers={"Host": "app.example.com:8080"}).status_code == 200
        assert c.get("/api/health", headers={"Host": "127.0.0.1:8000"}).status_code == 200
        assert c.get("/api/export", headers={"Host": "attacker.example"}).status_code == 400
        assert c.get("/api/health", headers={"Host": "example.com"}).status_code == 400
        assert c.get("/api/health", headers={"Host": "notexample.com"}).status_code == 400
        assert c.get("/api/health", headers={"Host": "app.example.com.evil.io"}).status_code == 400


def test_every_host_is_accepted_when_none_is_listed(client):
    assert client.get("/api/health", headers={"Host": "anything.example"}).status_code == 200


def test_head_on_health_answers_for_uptime_monitors(client):
    assert client.head("/api/health").status_code == 200
