import pytest

from app.dates import normalize_fecha
from app.domain import DomainError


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
