import logging
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app import config
from app.auth import AdminGuard
from app.config import load_settings

from .helpers import verify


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


def test_the_failure_map_stays_bounded_and_a_blocked_client_stays_blocked(monkeypatch):
    from app import auth

    monkeypatch.setattr(auth, "AUTH_MAX_TRACKED", 20)
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    guard = AdminGuard(load_settings())
    for _ in range(config.AUTH_MAX_FAILS):
        fail_once(guard, "10.9.0.1")
    for n in range(100):
        fail_once(guard, f"10.8.0.{n}")

    assert len(guard._fails) <= 20
    with pytest.raises(HTTPException) as blocked:
        guard.require_admin(SimpleNamespace(client=SimpleNamespace(host="10.9.0.1"), headers={}), "wrong")
    assert blocked.value.status_code == 429


def test_when_every_tracked_client_is_blocked_newcomers_share_one_blocked_counter(monkeypatch):
    from app import auth

    monkeypatch.setattr(auth, "AUTH_MAX_TRACKED", 3)
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    guard = AdminGuard(load_settings())
    for ip in ("10.7.0.1", "10.7.0.2", "10.7.0.3"):
        for _ in range(config.AUTH_MAX_FAILS):
            fail_once(guard, ip)

    for n in range(config.AUTH_MAX_FAILS):
        fail_once(guard, f"10.7.1.{n}")

    with pytest.raises(HTTPException) as blocked:
        guard.require_admin(SimpleNamespace(client=SimpleNamespace(host="10.7.2.1"), headers={}), "wrong")
    assert blocked.value.status_code == 429
    assert int(blocked.value.headers["Retry-After"]) > 0
    assert sorted(guard._fails) == ["10.7.0.1", "10.7.0.2", "10.7.0.3"]


def attempt_status(guard, ip):
    with pytest.raises(HTTPException) as failed:
        guard.require_admin(SimpleNamespace(client=SimpleNamespace(host=ip), headers={}), "wrong")
    return failed.value.status_code


def test_the_shared_overflow_counter_blocks_at_exactly_the_limit(monkeypatch):
    from app import auth

    monkeypatch.setattr(auth, "AUTH_MAX_TRACKED", 2)
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    guard = AdminGuard(load_settings())
    for ip in ("10.5.0.1", "10.5.0.2"):
        for _ in range(config.AUTH_MAX_FAILS):
            fail_once(guard, ip)

    statuses = [attempt_status(guard, f"10.5.1.{n}") for n in range(config.AUTH_MAX_FAILS + 1)]

    assert statuses == [401] * config.AUTH_MAX_FAILS + [429]


def test_a_purge_keeps_the_counters_that_have_not_expired(monkeypatch, clock):
    from app import auth

    monkeypatch.setattr(auth, "AUTH_MAX_TRACKED", 2)
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    guard = AdminGuard(load_settings())
    fail_once(guard, "10.4.0.1")
    clock[0] += 100
    for _ in range(config.AUTH_MAX_FAILS):
        fail_once(guard, "10.4.0.2")
    clock[0] += config.AUTH_WINDOW_S - 99

    assert attempt_status(guard, "10.4.0.3") == 401

    assert sorted(guard._fails) == ["10.4.0.2", "10.4.0.3"]
    assert attempt_status(guard, "10.4.0.2") == 429


def test_a_blocked_client_gets_retry_after_in_seconds(monkeypatch):
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    guard = AdminGuard(load_settings())
    for _ in range(config.AUTH_MAX_FAILS):
        fail_once(guard, "10.6.0.1")

    with pytest.raises(HTTPException) as blocked:
        guard.require_admin(SimpleNamespace(client=SimpleNamespace(host="10.6.0.1"), headers={}), "wrong")
    assert 0 < int(blocked.value.headers["Retry-After"]) <= config.AUTH_WINDOW_S


@pytest.mark.parametrize("raw,key", [
    ("203.0.113.9:51234", "203.0.113.9"),
    ("[2001:db8::1]:443", "2001:db8::/64"),
    ("not an address", "desconocida"),
])
def test_a_forwarded_address_with_a_port_counts_as_the_client_not_the_connection(raw, key):
    from app.auth import rate_limit_key

    assert rate_limit_key(raw) == key


def block(guard, ip):
    for _ in range(config.AUTH_MAX_FAILS):
        fail_once(guard, ip)


def blocked_retry_after(guard, ip):
    with pytest.raises(HTTPException) as blocked:
        guard.require_admin(SimpleNamespace(client=SimpleNamespace(host=ip), headers={}), "wrong")
    assert blocked.value.status_code == 429
    return int(blocked.value.headers["Retry-After"])


def test_retry_after_counts_down_the_rest_of_the_window(monkeypatch, clock):
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    guard = AdminGuard(load_settings())
    block(guard, "10.5.0.1")

    assert blocked_retry_after(guard, "10.5.0.1") == config.AUTH_WINDOW_S
    clock[0] += 100
    assert blocked_retry_after(guard, "10.5.0.1") == config.AUTH_WINDOW_S - 100
    clock[0] += config.AUTH_WINDOW_S - 101
    assert blocked_retry_after(guard, "10.5.0.1") == 1


def test_a_tracked_client_keeps_its_own_counter_when_the_map_is_full_and_everyone_is_blocked(monkeypatch):
    from app import auth

    monkeypatch.setattr(auth, "AUTH_MAX_TRACKED", 3)
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    guard = AdminGuard(load_settings())
    for ip in ("10.4.0.1", "10.4.0.2", "10.4.0.3"):
        block(guard, ip)

    blocked_retry_after(guard, "10.4.0.2")

    assert guard._overflow == (0, 0.0)
    assert sorted(guard._fails) == ["10.4.0.1", "10.4.0.2", "10.4.0.3"]


def test_once_the_window_passes_a_newcomer_is_tracked_again_instead_of_sharing_the_overflow(monkeypatch, clock):
    from app import auth

    monkeypatch.setattr(auth, "AUTH_MAX_TRACKED", 2)
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    guard = AdminGuard(load_settings())
    block(guard, "10.3.0.1")
    block(guard, "10.3.0.2")
    clock[0] += config.AUTH_WINDOW_S + 1

    fail_once(guard, "10.3.0.9")

    assert list(guard._fails) == ["10.3.0.9"]
    assert guard._overflow == (0, 0.0)
