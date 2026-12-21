import pytest

from app.domain import DomainError
from app.withdraw_all import retiro_total_sugerido, validate_retiro_total_monto, validate_retiro_total_valor


@pytest.mark.parametrize("cuotas,precio,valor,expected", [
    (10, 5, 100, (50, 50)),
    (0.001, 5, 100, (0.01, 99.99)),
    (10, 5, 20, (50, 0)),
])
def test_the_total_withdrawal_suggestion_pays_the_shares_and_leaves_the_rest(cuotas, precio, valor, expected):
    assert retiro_total_sugerido(cuotas, precio, valor) == pytest.approx(expected)


def test_the_suggestion_is_rounded_to_cents_with_no_float_residue():
    assert retiro_total_sugerido(1.0, 123.45, 123.45) == (123.45, 0.0)
    assert retiro_total_sugerido(1.0, 100.0, 100.00000000000001) == (100.0, 0.0)
    assert retiro_total_sugerido(3, 0.1, 5.3) == (0.3, 5.0)
    assert retiro_total_sugerido(1.0, 123.456, 200) == (123.46, 76.54)
    assert retiro_total_sugerido(1.0, 123.454, 200) == (123.45, 76.55)
    assert retiro_total_sugerido(1.0, 100.0, 200.006) == (100.0, 100.01)


def test_the_suggested_total_withdrawal_is_always_accepted_by_its_validation():
    for cuotas, precio in ((0.001, 5), (3, 0.002), (1234.5, 1.77)):
        validate_retiro_total_monto(retiro_total_sugerido(cuotas, precio, 1e6)[0], cuotas, precio)


def test_a_total_withdrawal_without_shares_says_so_before_judging_the_amount():
    with pytest.raises(DomainError, match="No tiene cuotas para retirar"):
        validate_retiro_total_monto(50, 0, 1)


@pytest.mark.parametrize("monto,ok", [(110.0, True), (90.0, True), (110.01, False), (89.99, False)])
def test_the_total_withdrawal_tolerance_is_inclusive_at_ten_percent(monto, ok):
    if ok:
        validate_retiro_total_monto(monto, 100, 1)
    else:
        with pytest.raises(DomainError):
            validate_retiro_total_monto(monto, 100, 1)


@pytest.mark.parametrize("monto,ok", [(5.99, True), (4.01, True), (6.01, False), (3.99, False)])
def test_a_small_total_withdrawal_uses_the_absolute_tolerance_of_one_dollar_not_ten_percent(monto, ok):
    # shares worth 5 USD: 10 % would be 0.5, the floor is 1
    if ok:
        validate_retiro_total_monto(monto, 5, 1)
    else:
        with pytest.raises(DomainError):
            validate_retiro_total_monto(monto, 5, 1)


@pytest.mark.parametrize("valor_total,ok", [(900.0, True), (800.0, True), (1000.0, True), (1001.0, False), (699.0, False), (0.0, False)])
def test_the_value_after_a_total_withdrawal_must_match_the_current_valuation_within_ten_percent(valor_total, ok):
    # fund 1000, payout 100 -> expected 900, tolerance 100
    if ok:
        validate_retiro_total_valor(100, valor_total, 1000)
    else:
        with pytest.raises(DomainError, match="registra primero la valuación vigente"):
            validate_retiro_total_valor(100, valor_total, 1000)
