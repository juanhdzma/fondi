from datetime import date

import pytest

from app.dates import normalize_fecha, reject_future
from app.domain import DomainError

from .helpers import ADMIN, db_rows


@pytest.mark.parametrize("raw,expected", [
    ("2026-01-10", "2026-01-10"),
    (" 2026-01-10 ", "2026-01-10"),
    ("2026-01-10\n", "2026-01-10"),
    ("2026-01-10T08:30", "2026-01-10T08:30"),
    ("2026-01-10 08:30", "2026-01-10T08:30"),
    ("2026-01-10 08:30:59", "2026-01-10T08:30:59"),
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


def test_today_local_is_the_bogota_date_not_the_utc_one():
    from datetime import date, datetime, timezone

    from app.dates import today_local

    assert today_local(datetime(2026, 1, 1, 2, 0, tzinfo=timezone.utc)) == date(2025, 12, 31)
    assert today_local(datetime(2026, 1, 1, 5, 0, tzinfo=timezone.utc)) == date(2026, 1, 1)


def test_now_local_is_bogota_time_to_the_minute():
    from datetime import datetime, timezone
    from app.dates import now_local
    assert now_local(datetime(2026, 3, 1, 3, 30, 59, tzinfo=timezone.utc)) == "2026-02-28T22:30"


def test_a_write_without_fecha_is_stamped_with_the_current_bogota_time(client):
    client.post("/api/participante", headers=ADMIN, json={"nombre": "Zeta", "accion": "agregar"})
    stamped = [p for p in db_rows("participantes_config")][0]["fecha"]
    assert normalize_fecha(stamped) == stamped and "T" in stamped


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


def test_the_clock_cannot_be_moved_by_the_client(client, today):
    today("2026-06-15")
    client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-06-10", "valor_total": 100, "trm": 4000})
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
    from app.dates import add_months
    assert add_months(day, months) == expected


def test_short_datetime_shows_the_time_only_when_there_is_one():
    from app.dates import short_datetime
    assert short_datetime("2026-03-05") == "5 mar"
    assert short_datetime("2026-03-05T08:09") == "5 mar, 08:09"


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
