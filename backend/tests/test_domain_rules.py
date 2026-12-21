import unicodedata

import pytest

from app.domain import (
    ACCIONES, AVISO_CUOTAS_DIFERENCIA, COLUMN_BOUNDS, ENUM_COLUMNS, PRECIO_BASE, TIPO_FLAGS, TIPOS,
    TOLERANCIA_CUOTAS, DomainError, build_avisos, check_bound, check_enum, clean_name, cop_del_movimiento,
    current_price, has_shares, share_pct,
)
from app.gains import money_gain, period_gain_pct
from app.figures import cop_resolver, daily_snapshots, resolve_trm
from app.messages import TIPO_LABELS, _PARTICIPANTE
from app.rates import resolve_write_trm


NON_NEGATIVE = [column for column, bound in COLUMN_BOUNDS.items() if bound.get("ge") == 0 and column not in ("precio_cuota", "cuotas_circ")]


@pytest.mark.parametrize("tipo,monto_cop,trm_dia,expected", [
    ("retiro", 999, 1, (250 * 4200, 4200)),
    ("retiro", 0, 0, (250 * 4200, 4200)),
    ("aporte", 832500, 3330, (832500, 3330)),
])
def test_cop_of_a_movement(tipo, monto_cop, trm_dia, expected):
    assert cop_del_movimiento(tipo, 250, monto_cop, trm_dia, 4200) == expected


def test_avisos_difference_is_tolerated_up_to_the_limit():
    assert AVISO_CUOTAS_DIFERENCIA == 0.01
    assert build_avisos(0.01, 0) == []
    assert [a["codigo"] for a in build_avisos(0.011, 0)] == ["cuotas_inconsistentes"]
    assert [a["codigo"] for a in build_avisos(0, 0.011)] == ["cuotas_inconsistentes"]


def test_avisos_without_a_valuation_warn_only_when_there_are_shares():
    assert build_avisos(0, None) == []
    assert [a["codigo"] for a in build_avisos(100, None)] == ["cuotas_inconsistentes"]


def test_avisos_compare_the_movement_total_with_the_last_valuation():
    assert build_avisos(90, 90) == []
    avisos = build_avisos(100, 250)
    assert [a["codigo"] for a in avisos] == ["cuotas_inconsistentes"]
    assert "100,0000" in avisos[0]["mensaje"] and "250,0000" in avisos[0]["mensaje"]


@pytest.mark.parametrize("column,value,message", [
    ("monto", 0, "debe ser mayor o igual a 0,01"),
    ("monto", 0.009, "debe ser mayor o igual a 0,01"),
    ("monto", -1, "debe ser mayor o igual a 0,01"),
    *[(column, -1, "debe ser mayor o igual a 0") for column in NON_NEGATIVE],
])
def test_check_bound_rejects_values_outside_the_rule(column, value, message):
    with pytest.raises(DomainError) as error:
        check_bound(value, column)
    assert str(error.value) == message


def test_check_bound_accepts_the_edge_of_each_rule_and_ignores_unbounded_columns():
    check_bound(0.01, "monto")
    for column in NON_NEGATIVE:
        check_bound(0, column)
    check_bound(-5, "cuotas")


def test_check_enum_lists_the_options_in_spanish():
    assert check_enum("aporte", "tipo") == "aporte"
    assert check_enum("mostrar", "accion") == "mostrar"
    with pytest.raises(DomainError, match="debe ser uno de estos valores: aporte, retiro"):
        check_enum("regalo", "tipo")
    with pytest.raises(DomainError, match="agregar, quitar, ocultar, mostrar"):
        check_enum("borrar", "accion")
    assert set(ENUM_COLUMNS) == {"tipo", "accion"}


def test_the_current_price_of_an_empty_history_is_the_base_price():
    assert current_price(None) == PRECIO_BASE
    assert current_price({"precio_cuota": 2.5}) == 2.5


def test_share_pct_ignores_negative_balances_and_an_empty_fund():
    assert share_pct(25, 100) == 25
    assert share_pct(-5, 100) == 0
    assert share_pct(5, 0) == 0


def test_share_pct_of_the_only_holder_is_exactly_one_hundred_even_with_float_noise():
    total = 0.1 + 0.2 + 0.3
    assert share_pct(0.1 + 0.2 + 0.3 + 1e-15, total) <= 100.0
    assert share_pct(total, total) == 100.0


def test_share_pct_treats_share_dust_as_no_shares():
    assert share_pct(4.5e-13, 100) == 0
    assert share_pct(50, 4.5e-13) == 0


def test_period_gain_pct_is_gain_over_the_capital_at_stake():
    assert period_gain_pct(0, 10, 110) == pytest.approx(10.0)
    assert period_gain_pct(100, 150, 1650) == pytest.approx(50 / 1600 * 100)
    assert period_gain_pct(0, 100, 100) is None


def test_period_gain_pct_ignores_a_capital_that_is_only_float_noise():
    assert period_gain_pct(0, 3e-15, 1.3e-14) is None
    assert period_gain_pct(0, -1.2e-14, 2e-14) is None
    assert period_gain_pct(0, 1e-3, 1.001) == pytest.approx(0.1)


def test_the_write_rate_prefers_the_sent_one_and_needs_some_rate():
    assert resolve_write_trm(4000, 3900) == 4000
    assert resolve_write_trm(None, 3900) == 3900
    with pytest.raises(DomainError, match="TRM"):
        resolve_write_trm(None, None)


@pytest.mark.parametrize("name", ["x\u202eevil", "a\u200bb", "ana\u2066"])
def test_names_with_format_characters_are_rejected(name):

    with pytest.raises(DomainError, match="control"):
        clean_name(name)


@pytest.mark.parametrize("name", ["a\u2028b", "a\u2029b", "a\ue000b", "a\u0378b"])
def test_names_with_separators_private_use_or_unassigned_characters_are_rejected(name):
    with pytest.raises(DomainError, match="control"):
        clean_name(name)


def test_names_are_stored_in_nfc_form():


    decomposed = unicodedata.normalize("NFD", "José")
    assert clean_name(decomposed) == "José" and len(clean_name(decomposed)) == 4


def test_every_type_and_action_has_its_flags_and_labels():

    assert set(TIPO_FLAGS) == set(TIPOS) == set(TIPO_LABELS)
    assert set(_PARTICIPANTE) == set(ACCIONES)


def test_has_shares_uses_the_tolerance_edge():

    assert has_shares(TOLERANCIA_CUOTAS * 2) and not has_shares(TOLERANCIA_CUOTAS) and not has_shares(0)


def contribution_cop(monto, monto_cop, trm_dia):
    return cop_del_movimiento("aporte", monto, monto_cop, trm_dia, 4000)


def test_the_percentage_tolerance_accepts_its_edge_and_rejects_the_next_peso():
    assert contribution_cop(1000, 4_040_404, 4000) == (4_040_404, 4000)
    with pytest.raises(DomainError):
        contribution_cop(1000, 4_040_405, 4000)


def test_a_small_amount_uses_the_absolute_minimum_tolerance():
    assert contribution_cop(0.01, 1.1, 10) == (1.1, 10)
    with pytest.raises(DomainError):
        contribution_cop(0.01, 1.11, 10)


def test_a_cop_amount_below_one_is_still_a_cop_amount():
    assert contribution_cop(0.0001, 0.5, 0) == (0.5, pytest.approx(5000))


@pytest.mark.parametrize("sent,expected", [(0.5, 0.5), (0, 3900), (None, 3900), (-1, 3900)])
def test_a_sent_rate_wins_only_when_positive(sent, expected):
    assert resolve_trm(sent, [{"fecha": "2026-01-01", "trm": 3900}]) == expected


def test_a_contribution_without_cop_counts_as_exactly_zero():
    aporte_sin_cop = {"tipo": "aporte", "monto_cop": 0, "monto": 10, "fecha": "2026-01-01"}
    value = cop_resolver([], 4000)(aporte_sin_cop)
    assert value == 0 and not isinstance(value, bool)


def test_an_old_withdrawal_without_cop_uses_its_days_rate_then_the_fallback():
    withdrawal = {"tipo": "retiro", "monto_cop": 0, "monto": 10, "fecha": "2026-01-01T10:00"}
    assert cop_resolver([{"fecha": "2026-01-01", "trm": 4200}], 4000)(withdrawal) == 42000
    assert cop_resolver([], 4000)(withdrawal) == 40000


@pytest.mark.parametrize("name", ["\ud800", "Ana\udfff", "\ud83d"])
def test_clean_name_rejects_lone_surrogates_that_cannot_be_encoded(name):
    with pytest.raises(DomainError, match="caracteres de control"):
        clean_name(name)


@pytest.mark.parametrize("value,cop,expected", [(-1.1e-13, False, 0.0), (1e-10, False, 0.0), (-2e-8, False, -2e-8), (-5e-7, True, 0.0), (2e-6, True, 2e-6)])
def test_float_residue_is_not_a_gain(value, cop, expected):
    assert money_gain(value, cop) == expected
    assert str(money_gain(value, cop))[0] != "-" or expected < 0


def test_daily_snapshots_keeps_the_last_valuation_of_each_day_whatever_the_date_format_or_arrival_order():
    rows = [
        {"fecha": "2026-01-10T09:00", "valor_total": 2},
        {"fecha": "2026-01-10", "valor_total": 1},
        {"fecha": "2026-01-11", "valor_total": 3},
        {"fecha": "2026-01-10T18:30:15", "valor_total": 4},
    ]

    assert [h["valor_total"] for h in daily_snapshots(rows)] == [4, 3]


def test_a_withdrawal_without_cop_takes_the_rate_of_the_valuation_of_its_day_in_any_date_format():
    withdrawal = {"tipo": "retiro", "monto": 10, "monto_cop": 0, "fecha": "2026-01-10"}
    snapshots = [{"fecha": "2026-01-10T09:00", "trm": 4200}]

    assert cop_resolver(snapshots, 4000)(withdrawal) == 42000
    assert cop_resolver(snapshots, 4000)({**withdrawal, "fecha": "2026-01-11"}) == 40000


def test_the_latest_positive_rate_is_the_same_in_sql_and_in_python(db):
    import random

    from app.db import fetch_all, get_conn, insert_row, last_trm
    from app.rates import latest_positive_trm

    rng = random.Random(7)
    for _ in range(40):
        with get_conn() as conn:
            insert_row(conn, "historial_fondo", {
                "fecha": f"2026-01-{rng.randint(1, 5):02d}T{rng.randint(0, 2):02d}:00", "valor_total": 1, "precio_cuota": 1,
                "cuotas_circ": 1, "trm": rng.choice([0, 0, 3900.0, 4000.0, 4100.0]),
            })
        with get_conn() as conn:
            assert last_trm(conn) == latest_positive_trm(fetch_all()["historial_fondo"])


def test_money_gain_zeroes_noise_but_keeps_the_first_real_amount():
    from app.gains import GAIN_NOISE_COP, GAIN_NOISE_USD

    assert money_gain(GAIN_NOISE_USD / 2) == 0 and money_gain(GAIN_NOISE_USD) == GAIN_NOISE_USD
    assert money_gain(GAIN_NOISE_COP / 2, cop=True) == 0 and money_gain(GAIN_NOISE_COP, cop=True) == GAIN_NOISE_COP


def test_money_gain_noise_floor_grows_with_the_size_of_the_operands():
    residue, big = 3e-9, 1e8

    assert money_gain(residue) == residue
    assert money_gain(residue, scale=big) == 0
    assert money_gain(0.5, scale=big) == 0.5


def test_the_exact_negative_tolerance_is_still_a_valid_balance():
    from app.domain import validate_saldo

    validate_saldo("Ana", 1.0, -(1.0 + TOLERANCIA_CUOTAS))
    with pytest.raises(DomainError):
        validate_saldo("Ana", 1.0, -(1.0 + 2 * TOLERANCIA_CUOTAS))


def test_rates_and_cop_between_zero_and_one_still_count_as_real_values():
    from app.domain import aporte_rate
    from app.rates import latest_positive_trm

    assert aporte_rate(100, 0, 0.5) == 0.5
    assert aporte_rate(100, 0.5, 0) == pytest.approx(0.005)
    assert latest_positive_trm([{"fecha": "2026-01-01", "trm": 0.5}]) == 0.5
    assert latest_positive_trm([{"fecha": "2026-01-01", "trm": 0.5}, {"fecha": "2026-01-02", "trm": 0}]) == 0.5


def test_a_purchase_towards_a_negative_balance_is_never_a_shortfall():
    from app.domain import validate_saldo

    validate_saldo("Ana", -5.0, 1.0)
    validate_saldo("Ana", -5.0, 0.0)


def test_the_shortfall_message_never_shows_a_negative_zero():
    from app.messages import saldo_insuficiente

    assert saldo_insuficiente("Ana", -4.5e-13, 1.0) == "Ana tiene 0,0000 cuotas y el retiro pide 1,0000"
    assert saldo_insuficiente("Ana", 2.5, 3.0) == "Ana tiene 2,5000 cuotas y el retiro pide 3,0000"


def test_the_gain_noise_floor_is_wired_with_the_scale_of_the_operands_in_every_figure():
    import math

    from app.figures import person_figures
    from app.summary import build_resumen

    big = 1e9
    off_by_one_ulp = math.nextafter(big, math.inf)
    hist = [{"fecha": "2026-01-01", "valor_total": off_by_one_ulp, "precio_cuota": 1.0, "cuotas_circ": big, "trm": 4000.0}]
    movs = [{"fecha": "2026-01-01", "persona": "Ana", "tipo": "aporte", "monto": big, "monto_cop": big * 4000.0,
             "cuotas": off_by_one_ulp, "trm_dia": 4000.0}]

    assert off_by_one_ulp - big > 1e-9
    assert build_resumen(hist, movs, [])["ganancia"] == 0
    assert person_figures(movs, 1.0, 4000.0, lambda m: m["monto_cop"])["ganancia"] == 0
