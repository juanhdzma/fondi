import pytest

from app.dates import normalize_fecha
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
