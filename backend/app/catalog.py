from typing import NamedTuple

from . import labels, messages
from .domain import DomainError

Cutoff = tuple[str, int] | None


class MovementPeriod(NamedTuple):
    key: str
    label: str
    cutoff: Cutoff


class ChartPeriod(NamedTuple):
    key: str
    label: str
    limit: int | None


class HeroRange(NamedTuple):
    key: str
    name: str
    short: str
    label: str
    phrase: str
    cutoff: Cutoff


RECENT_PERIODS = 12

MOVEMENT_PERIODS = (
    MovementPeriod("todo", "Todo el historial", None),
    MovementPeriod("30d", "Últimos 30 días", ("days", 30)),
    MovementPeriod("3m", "Últimos 3 meses", ("months", 3)),
    MovementPeriod("6m", "Últimos 6 meses", ("months", 6)),
    MovementPeriod("1a", "Último año", ("months", 12)),
)
MOVEMENT_PERIOD_CUTOFFS = {period.key: period.cutoff for period in MOVEMENT_PERIODS}
MOVEMENT_PERIOD_DEFAULT = "todo"
MOVEMENT_TYPE_ALL = "all"

CHART_PERIODS = (
    ChartPeriod("week", "Semana", RECENT_PERIODS),
    ChartPeriod("month", "Mes", RECENT_PERIODS),
    ChartPeriod("year", "Año", None),
)
CHART_PERIOD_DEFAULT = "month"

HERO_DEFAULT_RANGE = "1M"
HERO_RANGES = (
    HeroRange("1W", "1 semana", "1S", "1 semana", "En la última semana", ("days", 7)),
    HeroRange("2W", "2 semanas", "2S", "2 semanas", "En las últimas 2 semanas", ("days", 14)),
    HeroRange("1M", "1 mes", "1M", "1 mes", "En el último mes", ("months", 1)),
    HeroRange("3M", "3 meses", "3M", "3 meses", "En los últimos 3 meses", ("months", 3)),
    HeroRange("6M", "6 meses", "6M", "6 meses", "En los últimos 6 meses", ("months", 6)),
    HeroRange("1A", "1 año", "1A", "1 año", "En el último año", ("months", 12)),
    HeroRange("todo", "Todo", "Todo", "todo el período", "Desde el inicio", None),
)


def check_period(value: str) -> str:
    if value not in MOVEMENT_PERIOD_CUTOFFS:
        raise DomainError(f"{labels.FIELD_LABELS['periodo']}: {messages.must_be_one_of(MOVEMENT_PERIOD_CUTOFFS)}")
    return value
