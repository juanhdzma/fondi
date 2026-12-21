import logging

import pytest
from fastapi.testclient import TestClient

from app import auth, config
from app.main import create_app


@pytest.fixture
def proxied(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "w.db"))
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    monkeypatch.setenv("TRUST_PROXY", "1")
    with TestClient(create_app()) as c:
        yield c


@pytest.fixture
def clock(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(auth.time, "monotonic", lambda: now[0])
    return now


def verify(c, ip, key="no"):
    return c.post("/api/auth/verify", headers={"X-Admin-Key": key, "X-Forwarded-For": ip}).status_code


def test_another_clients_failure_does_not_unlock_a_blocked_one(proxied):
    for _ in range(config.AUTH_MAX_FAILS):
        verify(proxied, "10.1.0.1")
    assert verify(proxied, "10.1.0.1") == 429
    assert verify(proxied, "10.1.0.2") == 401
    assert verify(proxied, "10.1.0.1") == 429


def test_after_the_window_the_counter_restarts_from_zero(proxied, clock):
    for _ in range(config.AUTH_MAX_FAILS):
        verify(proxied, "10.1.0.3")
    clock[0] += config.AUTH_WINDOW_S + 1
    assert [verify(proxied, "10.1.0.3") for _ in range(config.AUTH_MAX_FAILS)] == [401] * config.AUTH_MAX_FAILS
    assert verify(proxied, "10.1.0.3") == 429


def test_each_failure_logs_its_attempt_number(proxied, caplog):
    caplog.set_level(logging.WARNING, logger="fondi")
    for _ in range(3):
        verify(proxied, "10.1.0.4")
    attempts = [r.getMessage().rsplit("intentos=", 1)[1] for r in caplog.records if "auth fallida" in r.getMessage()]
    assert attempts == ["1", "2", "3"]
