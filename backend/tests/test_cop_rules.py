import pytest

from app.domain import COP_COHERENCE_MIN, DomainError, cop_del_movimiento
from app.figures import cop_resolver, resolve_trm


def aporte(monto, monto_cop, trm_dia):
    return cop_del_movimiento("aporte", monto, monto_cop, trm_dia, 4000)


def test_the_percentage_tolerance_accepts_its_edge_and_rejects_the_next_peso():
    assert aporte(1000, 4_040_404, 4000) == (4_040_404, 4000)
    with pytest.raises(DomainError):
        aporte(1000, 4_040_405, 4000)


def test_a_small_amount_uses_the_absolute_minimum_tolerance():
    assert aporte(0.01, 0.1 + COP_COHERENCE_MIN, 10) == (0.1 + COP_COHERENCE_MIN, 10)
    with pytest.raises(DomainError):
        aporte(0.01, 0.1 + COP_COHERENCE_MIN + 0.01, 10)


def test_a_cop_amount_below_one_is_still_a_cop_amount():
    assert aporte(0.0001, 0.5, 0) == (0.5, pytest.approx(5000))


@pytest.mark.parametrize("sent,expected", [(0.5, 0.5), (0, 3900), (None, 3900), (-1, 3900)])
def test_a_sent_rate_wins_only_when_positive(sent, expected):
    assert resolve_trm(sent, [{"fecha": "2026-01-01", "trm": 3900}]) == expected


def test_a_contribution_without_cop_counts_as_exactly_zero():
    aporte_sin_cop = {"tipo": "aporte", "monto_cop": 0, "monto": 10, "fecha": "2026-01-01"}
    value = cop_resolver({}, 4000)(aporte_sin_cop)
    assert value == 0 and not isinstance(value, bool)


def test_an_old_withdrawal_without_cop_uses_its_days_rate_then_the_fallback():
    withdrawal = {"tipo": "retiro", "monto_cop": 0, "monto": 10, "fecha": "2026-01-01T10:00"}
    assert cop_resolver({"2026-01-01": {"trm": 4200}}, 4000)(withdrawal) == 42000
    assert cop_resolver({}, 4000)(withdrawal) == 40000
