import threading
import time

import pytest

from app import trm as trm_module
from app.config import TRM_MAX_STALE_S, TRM_RETRY_S
from app.domain import MAX_TRM
from app.trm import TrmProvider


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


@pytest.fixture
def remote(monkeypatch):
    calls = []
    outcomes = []

    def fake():
        calls.append(1)
        outcome = outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    monkeypatch.setattr(trm_module, "fetch_remote", fake)
    return calls, outcomes


def test_caches_the_rate_for_the_ttl(remote):
    calls, outcomes = remote
    outcomes.append(4100.5)
    clock = Clock()
    provider = TrmProvider(clock)
    assert provider.get() == {"trm": 4100.5, "fresca": True}
    clock.now += 3599
    assert provider.get() == {"trm": 4100.5, "fresca": True}
    assert len(calls) == 1


def test_refetches_after_the_ttl(remote):
    calls, outcomes = remote
    outcomes.extend([4100.0, 4200.0])
    clock = Clock()
    provider = TrmProvider(clock)
    provider.get()
    clock.now += 3601
    assert provider.get() == {"trm": 4200.0, "fresca": True}
    assert len(calls) == 2


def test_serves_the_stale_rate_when_the_source_fails(remote):
    _, outcomes = remote
    outcomes.extend([4100.0, TimeoutError("lento")])
    clock = Clock()
    provider = TrmProvider(clock)
    provider.get()
    clock.now += 3601
    assert provider.get() == {"trm": 4100.0, "fresca": False}


def test_without_any_rate_the_endpoint_answers_502(client, remote):
    _, outcomes = remote
    outcomes.append(OSError("sin red"))
    r = client.get("/api/trm")
    assert r.status_code == 502
    assert r.json() == {"detail": "No se pudo obtener la TRM"}


def test_endpoint_returns_the_rate(client, remote):
    _, outcomes = remote
    outcomes.append(4321.0)
    assert client.get("/api/trm").json() == {"trm": 4321.0, "fresca": True}


class Response:
    def __init__(self, body):
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self, size=-1):
        chunk, self.body = self.body[:size] if size and size > 0 else self.body, b""
        return chunk


@pytest.mark.parametrize("body", [b'[{"valor": "0"}]', b'[{"valor": "abc"}]', b"[]", b'[{"valor": "nan"}]'])
def test_fetch_remote_rejects_invalid_payloads(monkeypatch, body):
    monkeypatch.setattr(trm_module.urllib.request, "urlopen", lambda url, timeout: Response(body))
    with pytest.raises((ValueError, IndexError, KeyError)):
        trm_module.fetch_remote()


def test_fetch_remote_reads_the_value_with_the_configured_timeout(monkeypatch):
    seen = {}

    def fake_urlopen(url, timeout):
        seen.update(url=url, timeout=timeout)
        return Response(b'[{"valor": "4123.45"}]')

    monkeypatch.setattr(trm_module.urllib.request, "urlopen", fake_urlopen)
    assert trm_module.fetch_remote() == 4123.45
    assert seen["timeout"] == 4 and "datos.gov.co" in seen["url"]


def test_a_failure_is_not_retried_inside_the_retry_window(remote):
    calls, outcomes = remote
    outcomes.extend([OSError("sin red"), 4100.0])
    clock = Clock()
    provider = TrmProvider(clock)
    assert provider.get() is None and provider.get() is None
    assert len(calls) == 1
    clock.now += 59
    assert provider.get() is None and len(calls) == 1
    clock.now += 2
    assert provider.get() == {"trm": 4100.0, "fresca": True}
    assert len(calls) == 2


def test_the_retry_happens_exactly_when_the_window_closes(remote):
    calls, outcomes = remote
    outcomes.extend([OSError("sin red"), 4100.0])
    clock = Clock()
    provider = TrmProvider(clock)
    provider.get()
    clock.now += TRM_RETRY_S - 1
    assert provider.get() is None and len(calls) == 1
    clock.now += 1
    assert provider.get() == {"trm": 4100.0, "fresca": True}


def test_concurrent_requests_share_one_upstream_call(monkeypatch):

    calls = []
    others_arrived = threading.Event()

    def slow():
        calls.append(1)
        others_arrived.wait(timeout=5)
        raise OSError("caído")

    monkeypatch.setattr(trm_module, "fetch_remote", slow)
    provider = TrmProvider()
    results = []
    threads = [threading.Thread(target=lambda: results.append(provider.get())) for _ in range(8)]
    started = time.monotonic()
    [t.start() for t in threads]
    others_arrived.set()
    [t.join() for t in threads]
    assert len(calls) == 1 and results == [None] * 8
    assert time.monotonic() - started < 1


def test_the_cache_expires_exactly_at_the_ttl(remote):
    calls, outcomes = remote
    outcomes.extend([4100.0, 4200.0])
    clock = Clock()
    provider = TrmProvider(clock)
    provider.get()
    clock.now += 3600
    assert provider.get() == {"trm": 4200.0, "fresca": True}
    assert len(calls) == 2


@pytest.mark.parametrize("payload", [1e12, 0, -3, float("inf"), float("nan")])
def test_an_absurd_remote_rate_counts_as_a_failure(monkeypatch, payload):
    import io, json as json_module
    body = json_module.dumps([{"valor": str(payload)}]).encode()
    monkeypatch.setattr(trm_module.urllib.request, "urlopen", lambda *a, **k: io.BytesIO(body))
    with pytest.raises(ValueError):
        trm_module.fetch_remote()


def test_the_cap_itself_is_accepted(monkeypatch):
    import io, json as json_module
    body = json_module.dumps([{"valor": str(MAX_TRM)}]).encode()
    monkeypatch.setattr(trm_module.urllib.request, "urlopen", lambda *a, **k: io.BytesIO(body))
    assert trm_module.fetch_remote() == MAX_TRM


def test_a_response_larger_than_the_cap_counts_as_a_failure(monkeypatch):
    big = b'[{"valor": "4000"}' + b" " * 70_000 + b"]"
    monkeypatch.setattr(trm_module.urllib.request, "urlopen", lambda url, timeout: Response(big))
    with pytest.raises(ValueError):
        trm_module.fetch_remote()


def test_a_rate_older_than_the_stale_limit_is_not_served_when_the_source_fails(remote):
    _, outcomes = remote
    outcomes.extend([4100.0, TimeoutError("lento"), TimeoutError("lento")])
    clock = Clock()
    provider = TrmProvider(clock)
    provider.get()
    clock.now += TRM_MAX_STALE_S
    assert provider.get() == {"trm": 4100.0, "fresca": False}
    clock.now += 61
    assert provider.get() is None


class DrippingResponse:
    def __init__(self, ticks):
        self.reads = 0
        self.ticks = ticks

    def read(self, size):
        self.reads += 1
        self.ticks.append(1)
        return b" "

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def test_a_server_that_drips_bytes_cannot_hold_the_fetch_past_the_total_deadline(monkeypatch):
    elapsed = []
    response = DrippingResponse(elapsed)
    monkeypatch.setattr(trm_module.urllib.request, "urlopen", lambda *a, **k: response)
    monkeypatch.setattr(trm_module.time, "monotonic", lambda: len(elapsed))

    with pytest.raises(TimeoutError):
        trm_module.fetch_remote()

    assert response.reads <= trm_module.TRM_TIMEOUT_S + 2
