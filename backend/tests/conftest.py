import datetime as dt

import pytest
from fastapi.testclient import TestClient

from app import auth
from app.db import get_conn, init_db, insert_row
from app.main import create_app

TEAM = ("Ana", "Patico", "Otro", "Beto", "Cata", "Berta", "Carlos")


def pytest_configure(config):
    config.addinivalue_line("markers", "team: start the client with the TEAM participants already added")


@pytest.fixture
def client(request, tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")

    with TestClient(create_app()) as c:
        if request.node.get_closest_marker("team"):
            with get_conn() as conn:
                for name in TEAM:
                    insert_row(conn, "participantes_config", {"fecha": "2000-01-01T00:00", "nombre": name, "accion": "agregar"})
        yield c


@pytest.fixture
def clock(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(auth.time, "monotonic", lambda: now[0])
    return now


@pytest.fixture
def proxied(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "p.db"))
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    monkeypatch.setenv("TRUST_PROXY", "1")
    with TestClient(create_app()) as c:
        yield c


@pytest.fixture
def db(tmp_path, monkeypatch):
    path = tmp_path / "t.db"
    monkeypatch.setenv("DB_PATH", str(path))
    init_db()
    return str(path)


@pytest.fixture
def today(monkeypatch):
    def freeze(day: str):
        moment = dt.datetime.fromisoformat(f"{day}T12:00:00-05:00")
        monkeypatch.setattr("app.dates.utc_now", lambda: moment)
    return freeze
