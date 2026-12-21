import pytest

from app import domain
from app.domain import (
    PRECIO_BASE, TOLERANCIA_CUOTAS, DomainError, calcular_movimiento, calcular_valuacion, clean_name,
    validate_aporte_cop, validate_retiro_total, validate_saldo,
)


def test_aporte_prices_at_the_previous_fund_value():
    resultado = calcular_movimiento("aporte", 600, 1800, 1000)

    assert resultado.precio_antes == 1.2
    assert resultado.cuotas == 500
    assert resultado.precio_despues == 1.2


def test_withdrawing_the_whole_value_resets_the_price_to_the_base():
    resultado = calcular_movimiento("retiro", 1000, 0, 1000)

    assert resultado.cuotas == -1000
    assert resultado.cuotas_nuevas == 0
    assert resultado.precio_despues == PRECIO_BASE == 1


def test_aporte_rejects_a_negative_value_before():
    with pytest.raises(ValueError, match="no puede ser menor"):
        calcular_movimiento("aporte", 100, 50, 100)


def test_retiro_total_uses_the_amount_received_and_the_exact_shares():
    resultado = calcular_movimiento("retiro", 1150, 760.5, 1664.37, cuotas_retiro_total=1000.37)

    assert resultado.cuotas == -1000.37
    assert resultado.precio_antes == pytest.approx(1150 / 1000.37)
    assert resultado.precio_despues == pytest.approx(760.5 / 664)


def test_float_residue_counts_as_an_empty_fund():
    resultado = calcular_movimiento("aporte", 500, 500, 2e-13)

    assert resultado.precio_antes == 1
    assert resultado.cuotas == 500


def test_retiro_total_on_an_aporte_is_rejected():
    with pytest.raises(DomainError, match="Retiro total solo aplica a un retiro"):
        calcular_movimiento("aporte", 10, 110, 100, cuotas_retiro_total=5)


def test_validate_retiro_total_only_rejects_the_flag_on_an_aporte():
    validate_retiro_total("retiro", True)
    validate_retiro_total("retiro", False)
    validate_retiro_total("aporte", False)
    with pytest.raises(DomainError, match="Retiro total solo aplica a un retiro"):
        validate_retiro_total("aporte", True)


def test_validate_saldo_rejects_a_withdrawal_above_the_shares():
    with pytest.raises(DomainError, match=r"Ana tiene 10,0000 cuotas y el retiro pide 10,5000"):
        validate_saldo("Ana", 10, -10.5)


def test_validate_saldo_message_shows_more_decimals_when_both_figures_look_the_same():
    with pytest.raises(DomainError, match=r"Ana tiene 10,000000 cuotas y el retiro pide 10,000002"):
        validate_saldo("Ana", 10, -(10 + 2e-6))


def test_validate_saldo_tolerates_residue_and_ignores_aportes():
    validate_saldo("Ana", 10, -(10 + 1e-7))
    validate_saldo("Ana", 0, 5)
    with pytest.raises(DomainError):
        validate_saldo("Ana", 10, -(10 + 1e-5))


@pytest.mark.parametrize("valor", [400, 0])
def test_valuation_without_shares_is_an_error_whatever_the_value(valor):
    with pytest.raises(DomainError, match="No hay cuotas en circulación"):
        calcular_valuacion(valor, 0)


def test_valuation_with_residue_shares_is_an_error():
    with pytest.raises(DomainError, match="No hay cuotas en circulación"):
        calcular_valuacion(400, 1e-9)


def test_valuation_uses_the_outstanding_shares():
    v = calcular_valuacion(1200, 1000)

    assert (v.precio_cuota, v.cuotas_circ) == (1.2, 1000)


@pytest.mark.parametrize("cuotas_circ,rejected", [(9.9e-7, True), (1e-6, True), (1.0000001e-6, False)])
def test_valuation_tolerance_boundary(cuotas_circ, rejected):
    if rejected:
        with pytest.raises(DomainError, match="No hay cuotas en circulación"):
            calcular_valuacion(50, cuotas_circ)
    else:
        assert calcular_valuacion(50, cuotas_circ).precio_cuota == pytest.approx(50 / cuotas_circ)


def test_clean_name_trims_and_validates():
    assert clean_name("  Ana ") == "Ana"
    assert clean_name("x" * 80) == "x" * 80
    with pytest.raises(DomainError, match="no puede pasar de 80"):
        clean_name("x" * 81)
    with pytest.raises(DomainError, match="vacío"):
        clean_name("   ")
    with pytest.raises(DomainError, match="control"):
        clean_name("Ana\tPérez")


def test_only_an_aporte_requires_cop():
    validate_aporte_cop("aporte", 0.01)
    validate_aporte_cop("retiro", 0)
    with pytest.raises(DomainError, match="Un aporte necesita un monto en COP mayor que 0"):
        validate_aporte_cop("aporte", 0)


@pytest.mark.parametrize("cuotas_actuales,precio_esperado", [(9.9e-7, 1), (1e-6, 1), (0, 1)])
def test_fund_at_or_below_tolerance_prices_at_one(cuotas_actuales, precio_esperado):
    resultado = calcular_movimiento("aporte", 500, 1000, cuotas_actuales)

    assert resultado.precio_antes == precio_esperado
    assert resultado.cuotas == 500


def test_fund_just_above_tolerance_prices_from_value():
    cuotas_actuales = 1.0000001e-6

    resultado = calcular_movimiento("aporte", 500, 1000, cuotas_actuales)

    assert resultado.precio_antes == pytest.approx(500 / cuotas_actuales)
    assert resultado.precio_antes != 1


def test_partial_withdrawal_with_concrete_numbers():
    resultado = calcular_movimiento("retiro", 600, 1200, 1500)

    assert resultado.precio_antes == pytest.approx(1.2)
    assert resultado.cuotas == pytest.approx(-500)
    assert resultado.cuotas_nuevas == pytest.approx(1000)
    assert resultado.precio_despues == pytest.approx(1.2)


def test_withdrawal_leaving_float_residue_resets_price_to_one():
    resultado = calcular_movimiento("retiro", 99.9999995, 0.0000005, 100)

    assert 0 < resultado.cuotas_nuevas < TOLERANCIA_CUOTAS
    assert resultado.precio_despues == 1


def test_total_withdrawal_residue_below_tolerance_burns_to_zero():
    resultado = calcular_movimiento("retiro", 100, 3, 100 + 5e-7, cuotas_retiro_total=100)

    assert resultado.cuotas_nuevas == 0
    assert resultado.precio_despues == 1
    assert resultado.cuotas == -100


def test_total_withdrawal_residue_above_tolerance_is_kept():
    resultado = calcular_movimiento("retiro", 100, 4, 100 + 2e-6, cuotas_retiro_total=100)

    assert resultado.cuotas_nuevas == pytest.approx(2e-6)
    assert resultado.precio_despues == pytest.approx(4 / 2e-6)


@pytest.mark.parametrize("cuotas_persona", [0, 5e-7, 1e-6])
def test_total_withdrawal_person_at_or_below_tolerance_has_nothing_to_withdraw(cuotas_persona):
    with pytest.raises(DomainError, match="No tiene cuotas para retirar"):
        calcular_movimiento("retiro", 10, 90, 100, cuotas_retiro_total=cuotas_persona)


def test_total_withdrawal_person_just_above_tolerance_is_allowed():
    resultado = calcular_movimiento("retiro", 1, 99, 100, cuotas_retiro_total=1.0000001e-6)

    assert resultado.cuotas == -1.0000001e-6


def test_value_before_exactly_zero_with_shares_is_zero_value_share():
    with pytest.raises(DomainError, match="cuota con valor cero"):
        calcular_movimiento("aporte", 100, 100, 100)


def test_value_before_exactly_zero_without_shares_prices_at_one():
    resultado = calcular_movimiento("aporte", 100, 100, 0)

    assert resultado.precio_antes == 1
    assert resultado.cuotas == 100


@pytest.mark.parametrize("valor_fondo", [99.999, 97])
def test_negative_value_before_is_rejected_even_when_slightly_negative(valor_fondo):
    with pytest.raises(DomainError, match="no puede ser menor"):
        calcular_movimiento("aporte", 100, valor_fondo, 100)


class TestExactToleranceBoundary:
    """Con la tolerancia en 1 los restos son enteros exactos y el borde se prueba sin ruido de float."""

    @pytest.fixture(autouse=True)
    def integer_tolerance(self, monkeypatch):
        monkeypatch.setattr(domain, "TOLERANCIA_CUOTAS", 1)

    def test_price_after_a_contribution_that_leaves_exactly_the_tolerance_is_the_base(self):
        assert calcular_movimiento("aporte", 1, 50, 0).precio_despues == 1
        assert calcular_movimiento("aporte", 2, 50, 0).precio_despues == 25

    def test_total_withdrawal_leaving_exactly_the_tolerance_burns_to_zero(self):
        at_limit = calcular_movimiento("retiro", 10, 80, 11, cuotas_retiro_total=10)
        above = calcular_movimiento("retiro", 10, 80, 12, cuotas_retiro_total=10)

        assert (at_limit.cuotas_nuevas, at_limit.precio_despues) == (0, 1)
        assert (above.cuotas_nuevas, above.precio_despues) == (2, 40)

    def test_total_withdrawal_of_exactly_the_tolerance_has_nothing_to_withdraw(self):
        with pytest.raises(DomainError, match="No tiene cuotas para retirar"):
            calcular_movimiento("retiro", 10, 90, 100, cuotas_retiro_total=1)
        assert calcular_movimiento("retiro", 10, 90, 100, cuotas_retiro_total=2).cuotas == -2

    def test_validate_saldo_allows_exactly_the_tolerance_of_overdraft(self):
        validate_saldo("Ana", 10, -11)
        with pytest.raises(DomainError):
            validate_saldo("Ana", 10, -11.5)

    def test_valuation_with_exactly_the_tolerance_in_shares_is_rejected(self):
        with pytest.raises(DomainError):
            calcular_valuacion(50, 1)
        assert calcular_valuacion(50, 2).precio_cuota == 25


def test_validate_saldo_accepts_exactly_the_tolerance_and_rejects_just_past_it():
    validate_saldo("Ana", 10, -(10 + 1e-6))
    with pytest.raises(DomainError):
        validate_saldo("Ana", 10, -(10 + 2e-6))


def test_a_partial_withdrawal_that_empties_the_fund_leaves_no_negative_residue():
    result = calcular_movimiento("retiro", 11356.61, 0, 4078.608009794761)

    assert result.cuotas_nuevas == 0
    assert result.precio_despues == PRECIO_BASE


def test_a_contribution_keeps_its_shares_even_when_they_are_tiny():
    result = calcular_movimiento("aporte", 0.01, 1000.01, 1000.0)

    assert result.cuotas_nuevas == pytest.approx(1000.00999999)
