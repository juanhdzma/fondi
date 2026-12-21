import pytest

from app.idempotency import IDEMPOTENCY_REUSE_S, Idempotency

from .helpers import ADMIN, MOV_HEADER, aporte, db_rows, import_sheets

pytestmark = pytest.mark.team
KEY = {"Idempotency-Key": "attempt-1"}


def post(client, body, key="attempt-1"):
    return client.post("/api/movimiento", headers={**ADMIN, "Idempotency-Key": key}, json=body)


def test_a_retry_with_the_same_key_answers_the_same_and_inserts_once(client):
    first = post(client, aporte(monto=100))
    again = post(client, aporte(monto=100))

    assert (first.status_code, again.status_code) == (201, 201)
    assert again.json() == first.json()
    assert len(db_rows("movimientos")) == 1 and len(db_rows("historial_fondo")) == 1


def test_a_different_key_is_a_new_write(client):
    post(client, aporte(monto=100), "attempt-1")
    post(client, aporte(monto=100, fecha="2026-01-11T00:00", fondo={"valor_total": 200, "trm": 3300}), "attempt-2")

    assert len(db_rows("movimientos")) == 2


def test_without_a_key_every_request_writes(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=100))
    client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=100, fecha="2026-01-11T00:00", fondo={"valor_total": 200, "trm": 3300}))

    assert len(db_rows("movimientos")) == 2


def test_a_rejected_write_is_not_remembered_so_the_corrected_retry_goes_through(client):
    bad = post(client, aporte(persona="Nadie"))
    good = post(client, aporte(persona="Ana"))

    assert (bad.status_code, good.status_code) == (400, 201)


def test_the_key_covers_valuations_and_participants_too(client):
    for path, body in (
        ("/api/fondo", {"fecha": "2026-02-01T00:00", "valor_total": 100, "trm": 4000}),
        ("/api/participante", {"fecha": "2026-02-01T00:00", "nombre": "Nuevo", "accion": "agregar"}),
    ):
        client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=100))
        assert client.post(path, headers={**ADMIN, **KEY}, json=body).status_code == 201
        assert client.post(path, headers={**ADMIN, **KEY}, json=body).status_code == 201

    assert len(db_rows("historial_fondo")) == 2 and len([p for p in db_rows("participantes_config") if p["nombre"] == "Nuevo"]) == 1


def test_the_same_key_on_another_endpoint_is_independent(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=100))
    client.post("/api/fondo", headers={**ADMIN, **KEY}, json={"fecha": "2026-02-01T00:00", "valor_total": 100, "trm": 4000})
    r = client.post("/api/participante", headers={**ADMIN, **KEY}, json={"fecha": "2026-02-01T00:00", "nombre": "Nuevo", "accion": "agregar"})

    assert r.status_code == 201 and len(db_rows("historial_fondo")) == 2


def test_the_key_must_be_short(client):
    r = post(client, aporte(), "x" * 101)

    assert r.status_code == 422
    assert r.json()["detail"] == "Clave de guardado: no puede pasar de 100 caracteres"


def test_entries_expire_and_the_store_is_bounded(monkeypatch):
    from app import idempotency

    now = [100.0]
    monkeypatch.setattr(idempotency.time, "monotonic", lambda: now[0])
    store, calls = Idempotency(ttl=10, max_entries=2), []

    def write():
        calls.append(1)
        return {"n": len(calls)}

    assert store.run("s", "a", "body", write) == store.run("s", "a", "body", write) == {"n": 1}
    now[0] += 9.99
    assert store.run("s", "a", "body", write) == {"n": 1}
    now[0] += 0.01
    assert store.run("s", "a", "body", write) == {"n": 2}
    store.run("s", "b", "body", write)
    store.run("s", "c", "body", write)
    assert store.run("s", "b", "body", write) == {"n": 3}
    assert store.run("s", "c", "body", write) == {"n": 4}
    assert len(calls) == 4
    assert store.run("s", "a", "body", write) == {"n": 5}


def test_the_same_key_with_other_data_is_refused_and_writes_nothing(client):
    post(client, aporte(monto=100))
    again = post(client, aporte(monto=500, fondo={"valor_total": 600, "trm": 3300}))

    assert again.status_code == 409
    assert again.json()["detail"].startswith("Un guardado anterior sin respuesta pudo haberse hecho con otros datos")
    assert [row["monto"] for row in db_rows("movimientos")] == [100]


@pytest.mark.parametrize("path, first, second", [
    ("/api/fondo", {"fecha": "2026-02-01T00:00", "valor_total": 100, "trm": 4000}, {"fecha": "2026-02-01T00:00", "valor_total": 150, "trm": 4000}),
    ("/api/participante", {"fecha": "2026-02-01T00:00", "nombre": "Nuevo", "accion": "agregar"}, {"fecha": "2026-02-01T00:00", "nombre": "Otro2", "accion": "agregar"}),
])
def test_the_body_check_covers_valuations_and_participants(client, path, first, second):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(monto=100))

    assert client.post(path, headers={**ADMIN, **KEY}, json=first).status_code == 201
    assert client.post(path, headers={**ADMIN, **KEY}, json=second).status_code == 409


def test_the_ttl_reaches_the_ui_through_meta(client):
    assert client.get("/api/all").json()["meta"]["idempotencia_reuso_s"] == IDEMPOTENCY_REUSE_S


@pytest.fixture
def moving_clock(monkeypatch):
    import datetime as dt

    now = [dt.datetime(2026, 3, 1, 15, 0, 50, tzinfo=dt.timezone.utc)]
    monkeypatch.setattr("app.dates.utc_now", lambda: now[0])
    return now


@pytest.mark.parametrize("path, body, table", [
    ("/api/movimiento", {"persona": "Ana", "tipo": "aporte", "monto": 100, "monto_cop": 330000, "trm_dia": 3300, "fondo": {"valor_total": 100, "trm": 3300}}, "movimientos"),
    ("/api/fondo", {"valor_total": 150, "trm": 4000}, "historial_fondo"),
    ("/api/participante", {"nombre": "Nuevo", "accion": "agregar"}, "participantes_config"),
])
def test_a_retry_without_a_date_that_crosses_the_minute_answers_the_saved_result(client, moving_clock, path, body, table):
    import datetime as dt

    if path != "/api/movimiento":
        client.post("/api/movimiento", headers=ADMIN, json={**aporte(monto=100), "fecha": "2026-03-01T09:00"})
    before = len(db_rows(table))
    first = client.post(path, headers={**ADMIN, **KEY}, json=body)
    moving_clock[0] += dt.timedelta(seconds=75)
    again = client.post(path, headers={**ADMIN, **KEY}, json=body)

    assert (first.status_code, again.status_code) == (201, 201)
    assert again.json() == first.json()
    assert len(db_rows(table)) == before + 1


def test_a_retry_without_a_date_with_other_data_is_still_refused(client, moving_clock):
    import datetime as dt

    body = {"persona": "Ana", "tipo": "aporte", "monto_cop": 330000, "trm_dia": 3300, "fondo": {"valor_total": 100, "trm": 3300}}
    post(client, {**body, "monto": 100})
    moving_clock[0] += dt.timedelta(seconds=75)

    assert post(client, {**body, "monto": 50, "monto_cop": 165000}).status_code == 409


def test_a_destructive_import_forgets_the_remembered_answers_so_the_same_key_writes_again(client):
    body = {"fecha": "2026-02-01T00:00", "nombre": "Zed", "accion": "agregar"}
    headers = {**ADMIN, **KEY}
    assert client.post("/api/participante", headers=headers, json=body).status_code == 201

    assert import_sheets(client, {"movimientos": [MOV_HEADER]}).status_code == 200
    assert db_rows("participantes_config") == []

    assert client.post("/api/participante", headers=headers, json=body).status_code == 201
    assert [p["nombre"] for p in db_rows("participantes_config")] == ["Zed"]


def test_only_the_expired_entry_is_forgotten(monkeypatch):
    from app import idempotency

    now = [0.0]
    monkeypatch.setattr(idempotency.time, "monotonic", lambda: now[0])
    store, calls = Idempotency(ttl=100, max_entries=10), []

    def write():
        calls.append(1)
        return {"n": len(calls)}

    store.run("s", "a", "body", write)
    now[0] = 60
    store.run("s", "b", "body", write)
    now[0] = 120

    assert store.run("s", "b", "body", write) == {"n": 2}
    assert len(calls) == 2
    assert store.run("s", "a", "body", write) == {"n": 3}
