import logging
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app import config
from app.auth import UNKNOWN_CLIENT, AdminGuard, rate_limit_key
from app.config import load_settings
from app.main import create_app

from .helpers import assert_db_empty, verify


def test_auth_verify(client):
    r = client.post("/api/auth/verify")
    assert r.status_code == 401

    r = client.post("/api/auth/verify", headers={"X-Admin-Key": "s3cret"})
    assert r.status_code == 200


def test_admin_password_defaults_to_admin_when_unset(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.delenv("ADMIN_PASSWORD", raising=False)

    with TestClient(create_app()) as c:
        r = c.post("/api/auth/verify", headers={"X-Admin-Key": "admin"})
        assert r.status_code == 200

        r = c.post("/api/auth/verify", headers={"X-Admin-Key": "not-admin"})
        assert r.status_code == 401


def test_non_ascii_admin_key_gives_401_not_500(client):
    # El browser manda los valores de header en latin-1; Starlette los decodifica a str y
    # secrets.compare_digest sobre str no-ASCII tiraba TypeError → 500 en vez de 401.
    r = client.post("/api/auth/verify", headers={"X-Admin-Key": "clavé".encode("latin-1")})
    assert r.status_code == 401


def test_a_non_ascii_password_works_when_the_client_sends_its_utf8_bytes(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "u.db"))
    monkeypatch.setenv("ADMIN_PASSWORD", "contraseña-Ñ")
    with TestClient(create_app()) as client:
        ok = client.post("/api/auth/verify", headers={"X-Admin-Key": "contraseña-Ñ".encode()})
        wrong = client.post("/api/auth/verify", headers={"X-Admin-Key": "contrasena-N".encode()})
    assert (ok.status_code, wrong.status_code) == (200, 401)


def test_post_movimiento_requires_auth(client):
    payload = {
        "fecha": "2026-01-10T00:00", "persona": "Patico", "tipo": "aporte",
        "monto": 100, "monto_cop": 330000, "trm_dia": 3300,
        "fondo": {"valor_total": 100, "trm": 3300},
    }
    r = client.post("/api/movimiento", json=payload)
    assert r.status_code == 401

    r = client.post("/api/movimiento", json=payload, headers={"X-Admin-Key": "wrong"})
    assert r.status_code == 401
    assert_db_empty(client)


@pytest.mark.parametrize("path,body", [
    ("/api/fondo", {"fecha": "2026-01-10", "valor_total": 100, "trm": 3300}),
    ("/api/participante", {"fecha": "2026-01-10", "nombre": "Ana", "accion": "agregar"}),
])
def test_other_writes_require_auth_and_store_nothing(client, path, body):
    assert client.post(path, json=body).status_code == 401
    assert client.post(path, json=body, headers={"X-Admin-Key": "wrong"}).status_code == 401
    assert_db_empty(client)


def test_auth_locks_out_after_too_many_failures(client):
    for _ in range(10):
        assert client.post("/api/auth/verify", headers={"X-Admin-Key": "no"}).status_code == 401

    r = client.post("/api/auth/verify", headers={"X-Admin-Key": "no"})
    assert r.status_code == 429
    assert r.json()["detail"] == "Demasiados intentos fallidos, espera unos minutos"
    # Bloqueo por origen, no por clave: la correcta tampoco pasa hasta que expire la ventana.
    assert client.post("/api/auth/verify", headers={"X-Admin-Key": "s3cret"}).status_code == 429


def test_rate_limit_uses_forwarded_for_only_with_trust_proxy(tmp_path, monkeypatch):
    # Detrás de un proxy todos comparten IP y un intento fallido bloqueaba a todos. Con
    # TRUST_PROXY el contador es por cliente real; sin él el header se ignora, porque si no
    # cualquiera se saltaría el límite mandando un X-Forwarded-For distinto en cada intento.
    monkeypatch.setenv("DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    monkeypatch.setenv("TRUST_PROXY", "1")

    with TestClient(create_app()) as c:
        for _ in range(10):
            c.post("/api/auth/verify", headers={"X-Admin-Key": "no", "X-Forwarded-For": "10.0.0.1"})

        bloqueado = c.post("/api/auth/verify", headers={"X-Admin-Key": "no", "X-Forwarded-For": "10.0.0.1"})
        assert bloqueado.status_code == 429

        # el proxy agrega la IP real al final: lo que va antes lo escribe el cliente
        falsificado = c.post("/api/auth/verify",
                             headers={"X-Admin-Key": "no", "X-Forwarded-For": "6.6.6.6, 10.0.0.1"})
        assert falsificado.status_code == 429

        otro = c.post("/api/auth/verify", headers={"X-Admin-Key": "s3cret", "X-Forwarded-For": "10.0.0.2"})
        assert otro.status_code == 200


def test_rate_limit_ignores_forwarded_for_without_trust_proxy(client):
    for i in range(10):
        client.post("/api/auth/verify", headers={"X-Admin-Key": "no", "X-Forwarded-For": f"10.0.0.{i}"})

    r = client.post("/api/auth/verify", headers={"X-Admin-Key": "no", "X-Forwarded-For": "10.0.0.99"})
    assert r.status_code == 429


def test_rate_limit_key_groups_ipv6_by_64_and_leaves_ipv4():
    assert rate_limit_key("2001:db8:1:2:aaaa::1") == rate_limit_key("2001:db8:1:2:bbbb:cccc:dddd:eeee")
    assert rate_limit_key("2001:db8:1:2::1") != rate_limit_key("2001:db8:1:3::1")
    assert rate_limit_key("10.0.0.1") == "10.0.0.1"
    assert rate_limit_key("::ffff:10.0.0.5") == "10.0.0.5"
    assert rate_limit_key("::ffff:10.0.0.5") != rate_limit_key("::ffff:10.0.0.6")
    assert rate_limit_key("desconocida") == "desconocida"


def test_two_ipv6_from_the_same_64_share_a_counter(proxied):
    for i in range(10):
        assert verify(proxied, f"2001:db8:1:2::{i + 1}") == 401
    assert verify(proxied, "2001:db8:1:2:ffff::9") == 429
    assert verify(proxied, "2001:db8:1:3::1") == 401


def test_a_correct_key_does_not_reset_the_counter(proxied):
    for _ in range(9):
        assert verify(proxied, "10.0.0.5") == 401
    assert verify(proxied, "10.0.0.5", key="s3cret") == 200
    assert verify(proxied, "10.0.0.5") == 401
    assert verify(proxied, "10.0.0.5") == 429


def test_attempt_ten_is_unauthorized_and_eleven_is_blocked_per_ip_independently(proxied):
    for attempt in range(config.AUTH_MAX_FAILS):
        assert verify(proxied, "10.0.1.1") == 401, attempt
    assert verify(proxied, "10.0.1.1") == 429

    for attempt in range(config.AUTH_MAX_FAILS):
        assert verify(proxied, "10.0.1.2") == 401, attempt
    assert verify(proxied, "10.0.1.2", key="s3cret") == 429
    assert verify(proxied, "10.0.1.3", key="s3cret") == 200


def test_the_window_expires(proxied, clock):
    for _ in range(10):
        verify(proxied, "10.0.0.6")
    assert verify(proxied, "10.0.0.6", key="s3cret") == 429
    clock[0] += config.AUTH_WINDOW_S - 1
    assert verify(proxied, "10.0.0.6", key="s3cret") == 429
    clock[0] += 2
    assert verify(proxied, "10.0.0.6", key="s3cret") == 200


def test_the_lockout_lasts_through_the_exact_end_of_the_window(proxied, clock):
    for _ in range(10):
        verify(proxied, "10.0.0.7")

    clock[0] += config.AUTH_WINDOW_S
    assert verify(proxied, "10.0.0.7", key="s3cret") == 429
    clock[0] += 0.001
    assert verify(proxied, "10.0.0.7", key="s3cret") == 200


def test_the_window_is_fixed_from_the_first_failure_and_does_not_slide(proxied, clock):
    verify(proxied, "10.0.0.8")
    clock[0] += config.AUTH_WINDOW_S - 1
    for _ in range(8):
        assert verify(proxied, "10.0.0.8") == 401
    clock[0] += 2

    assert verify(proxied, "10.0.0.8") == 401
    assert verify(proxied, "10.0.0.8", key="s3cret") == 200


def fail_once(guard, ip):
    request = SimpleNamespace(client=SimpleNamespace(host=ip), headers={})
    with pytest.raises(HTTPException):
        guard.require_admin(request, "wrong")


def test_expired_counters_of_other_clients_are_dropped(monkeypatch, clock):
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    guard = AdminGuard(load_settings())
    fail_once(guard, "10.0.0.9")
    clock[0] += config.AUTH_WINDOW_S + 1

    fail_once(guard, "10.0.0.10")

    assert list(guard._fails) == ["10.0.0.10"]


def settings_with(password, monkeypatch, tmp_path):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "e.db"))
    monkeypatch.setenv("ADMIN_PASSWORD", password)
    return create_app()


@pytest.mark.parametrize("password", ["", "   "])
def test_an_empty_admin_password_falls_back_to_the_default_and_warns(tmp_path, monkeypatch, caplog, password):
    with caplog.at_level(logging.WARNING, logger="fondi"), TestClient(settings_with(password, monkeypatch, tmp_path)) as c:
        assert c.post("/api/auth/verify", headers={"X-Admin-Key": ""}).status_code == 401
        assert c.post("/api/auth/verify", headers={"X-Admin-Key": "x"}).status_code == 401
        assert c.post("/api/auth/verify", headers={"X-Admin-Key": "admin"}).status_code == 200
    assert [r for r in caplog.records if "ADMIN_PASSWORD" in r.getMessage()]


def test_each_client_address_has_its_own_counter(tmp_path, monkeypatch):
    app = settings_with("s3cret", monkeypatch, tmp_path)
    with TestClient(app, client=("1.2.3.4", 5000)) as first, TestClient(app, client=("5.6.7.8", 5000)) as second:
        for _ in range(10):
            assert first.post("/api/auth/verify", headers={"X-Admin-Key": "no"}).status_code == 401
        assert first.post("/api/auth/verify", headers={"X-Admin-Key": "s3cret"}).status_code == 429

        assert second.post("/api/auth/verify", headers={"X-Admin-Key": "no"}).status_code == 401
        assert second.post("/api/auth/verify", headers={"X-Admin-Key": "s3cret"}).status_code == 200


def test_a_request_without_a_client_address_falls_back_to_the_unknown_bucket(monkeypatch):
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    guard = AdminGuard(load_settings())

    assert guard.client_ip(SimpleNamespace(client=None, headers={})) == UNKNOWN_CLIENT
    assert guard.client_ip(SimpleNamespace(client=SimpleNamespace(host="1.2.3.4"), headers={})) == "1.2.3.4"


@pytest.mark.parametrize("password", ["admin", "change-me"])
def test_default_password_warning_without_printing_it(tmp_path, monkeypatch, caplog, password):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "w.db"))
    monkeypatch.setenv("ADMIN_PASSWORD", password)
    with caplog.at_level(logging.WARNING, logger="fondi"), TestClient(create_app()):
        pass
    warnings = [r.getMessage() for r in caplog.records if "ADMIN_PASSWORD" in r.getMessage()]
    assert len(warnings) == 1 and password not in warnings[0]


def test_no_warning_with_a_custom_password(client, caplog, monkeypatch):
    monkeypatch.setenv("ADMIN_PASSWORD", "a-long-custom-password")
    with caplog.at_level(logging.WARNING, logger="fondi"), TestClient(create_app()):
        pass
    assert not [r for r in caplog.records if "ADMIN_PASSWORD" in r.getMessage()]


def test_two_mapped_ipv4_clients_do_not_share_a_counter(proxied):
    for _ in range(10):
        assert verify(proxied, "::ffff:10.0.0.5") == 401
    assert verify(proxied, "::ffff:10.0.0.5") == 429
    assert verify(proxied, "::ffff:10.0.0.6") == 401


def test_the_lockout_is_logged_once_and_a_forged_address_stays_on_one_line(proxied, caplog):
    caplog.set_level(logging.WARNING, logger="fondi")
    for _ in range(12):
        verify(proxied, "10.0.0.7\nfake line")
    messages = [r.getMessage() for r in caplog.records if "auth" in r.getMessage()]
    assert sum("auth bloqueada" in m for m in messages) == 1
    assert all("\n" not in m for m in messages)


def test_a_short_custom_password_warns_about_its_length(tmp_path, monkeypatch, caplog):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "w.db"))
    monkeypatch.setenv("ADMIN_PASSWORD", "1234")
    with caplog.at_level(logging.WARNING, logger="fondi"), TestClient(create_app()):
        pass
    warnings = [r.getMessage() for r in caplog.records if "ADMIN_PASSWORD" in r.getMessage()]
    assert len(warnings) == 1 and "1234" not in warnings[0] and "12" in warnings[0]


class CountingFails(dict):
    scans = 0

    def items(self):
        type(self).scans += 1
        return super().items()


def test_expired_counters_are_scanned_once_per_window_not_once_per_failure(monkeypatch, clock):
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    guard = AdminGuard(load_settings())
    guard._fails = CountingFails()

    for index in range(50):
        fail_once(guard, f"10.0.0.{index}")
    assert CountingFails.scans == 1

    clock[0] += config.AUTH_WINDOW_S + 1
    fail_once(guard, "10.0.1.1")
    assert CountingFails.scans == 2
    assert list(guard._fails) == ["10.0.1.1"]
