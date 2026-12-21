from datetime import date, datetime, timezone

import pytest

from app.dates import add_months, normalize_fecha, now_local, reject_future, short_datetime, today_local
from app.domain import DomainError

from .helpers import ADMIN, aporte, db_rows


@pytest.mark.parametrize("raw,expected", [
    ("2026-01-10", "2026-01-10"),
    (" 2026-01-10 ", "2026-01-10"),
    ("2026-01-10\n", "2026-01-10"),
    ("2026-01-10T08:30", "2026-01-10T08:30"),
    ("2026-01-10 08:30", "2026-01-10T08:30"),
    ("2026-01-10 08:30:59", "2026-01-10T08:30:59"),
    ("2026-01-10T10:00:00", "2026-01-10T10:00"),
    ("2026-01-10 00:00:00", "2026-01-10"),
    ("2026-01-10T00:00", "2026-01-10"),
    ("2026-01-10T00:00:00", "2026-01-10"),
    ("2026-01-10T10:30:00", "2026-01-10T10:30"),
    ("2024-02-29", "2024-02-29"),
])
def test_accepted_formats_are_normalized(raw, expected):
    assert normalize_fecha(raw) == expected


@pytest.mark.parametrize("raw", [
    "hola", "", "2026-13-01", "2026-00-10", "2026-02-30", "2025-02-29", "2026-01-10T24:00",
    "2026-01-10T08:61", "10/01/2026", "2026-1-10", "2026-01-10T8:30", "２０２６-01-10",
])
def test_non_real_dates_or_other_formats_are_rejected(raw):
    with pytest.raises(DomainError, match="no es una fecha válida"):
        normalize_fecha(raw)


@pytest.mark.parametrize("raw", ["0205-01-02", "1999-12-31", "1999-12-31T23:59"])
def test_a_date_before_the_floor_is_rejected_so_a_year_typo_cannot_be_saved(raw):
    with pytest.raises(DomainError, match="no puede ser anterior al 2000-01-01"):
        normalize_fecha(raw)


def test_the_floor_itself_is_accepted():
    assert normalize_fecha("2000-01-01") == "2000-01-01"


def test_today_local_is_the_bogota_date_not_the_utc_one():
    assert today_local(datetime(2026, 1, 1, 2, 0, tzinfo=timezone.utc)) == date(2025, 12, 31)
    assert today_local(datetime(2026, 1, 1, 5, 0, tzinfo=timezone.utc)) == date(2026, 1, 1)


def test_now_local_is_bogota_time_to_the_minute():
    assert now_local(datetime(2026, 3, 1, 3, 30, 59, tzinfo=timezone.utc)) == "2026-02-28T22:30"


def test_a_write_without_fecha_is_stamped_with_the_current_bogota_time(client):
    client.post("/api/participante", headers=ADMIN, json={"nombre": "Zeta", "accion": "agregar"})
    stamped = [p for p in db_rows("participantes_config")][0]["fecha"]
    assert normalize_fecha(stamped) == stamped and "T" in stamped


@pytest.mark.team
def test_a_default_date_at_midnight_in_bogota_is_the_day_alone_so_later_same_day_writes_win(client, monkeypatch):
    midnight = datetime(2026, 6, 15, 5, 0, tzinfo=timezone.utc)
    monkeypatch.setattr("app.dates.utc_now", lambda: midnight)
    payload = {k: v for k, v in aporte().items() if k != "fecha"}

    client.post("/api/movimiento", headers=ADMIN, json=payload)
    client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-06-15", "valor_total": 150, "trm": 4000})

    assert {r["fecha"] for r in db_rows("historial_fondo")} == {"2026-06-15"}
    assert client.get("/api/all").json()["fondo"]["ultima"]["valor_total"] == 150


def test_future_dates_are_rejected_but_the_current_moment_is_not(today):
    today("2026-06-15")
    assert reject_future("2026-06-15") == "2026-06-15"
    assert reject_future("2026-06-15T12:00") == "2026-06-15T12:00"
    for future in ("2026-06-16", "2026-06-15T12:01", "2062-01-01"):
        with pytest.raises(DomainError, match="fecha futura"):
            reject_future(future)


def test_a_write_with_a_future_date_is_rejected_and_nothing_is_saved(client, today):
    today("2026-06-15")
    r = client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-06-16", "valor_total": 100, "trm": 4000})
    assert r.status_code == 422
    assert r.json()["detail"] == "Fecha: no puede ser una fecha futura"
    assert db_rows("historial_fondo") == []


@pytest.mark.team
def test_the_clock_cannot_be_moved_by_the_client(client, today):
    today("2026-06-15")
    client.post("/api/movimiento", headers=ADMIN, json=aporte(fecha="2026-06-10"))
    texts = {client.get(f"/api/all{query}").json()["fondo"]["frescura"]["texto"] for query in ("", "?hoy=2000-01-01")}
    assert texts == {"Actualizado hace 5 días · última valuación 10 jun"}


@pytest.mark.parametrize("day,months,expected", [
    (date(2026, 1, 31), 1, date(2026, 2, 28)),
    (date(2028, 1, 31), 1, date(2028, 2, 29)),
    (date(2026, 3, 31), -1, date(2026, 2, 28)),
    (date(2026, 12, 15), 1, date(2027, 1, 15)),
    (date(2026, 1, 15), -1, date(2025, 12, 15)),
    (date(2026, 5, 31), -3, date(2026, 2, 28)),
])
def test_add_months_clamps_the_day_and_crosses_years(day, months, expected):
    assert add_months(day, months) == expected


def test_short_datetime_shows_the_time_only_when_there_is_one():
    assert short_datetime("2026-03-05") == "5 mar"
    assert short_datetime("2026-03-05T08:09") == "5 mar, 08:09"
    assert short_datetime("2026-03-05T08:09:30") == "5 mar, 08:09"


def test_a_timestamp_with_seconds_in_the_current_minute_is_not_future(today):
    today("2026-06-15")
    assert reject_future("2026-06-15T12:00:30") == "2026-06-15T12:00:30"
    assert reject_future("2026-06-15T12:00") == "2026-06-15T12:00"
    with pytest.raises(DomainError):
        reject_future("2026-06-15T12:01:00")


def test_a_date_only_value_is_future_only_after_today(today):
    today("2026-06-15")
    assert reject_future("2026-06-15") == "2026-06-15"
    with pytest.raises(DomainError):
        reject_future("2026-06-16")


def test_reject_future_uses_the_injected_clock_and_compares_to_the_minute():
    moment = datetime(2026, 6, 15, 17, 30, tzinfo=timezone.utc)

    assert reject_future("2026-06-15T12:30", moment) == "2026-06-15T12:30"
    assert reject_future("2026-06-15", moment) == "2026-06-15"
    with pytest.raises(DomainError):
        reject_future("2026-06-15T12:31", moment)
    with pytest.raises(DomainError):
        reject_future("2026-06-16", moment)
