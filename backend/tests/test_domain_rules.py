import pytest

from app.domain import (
    AVISO_CUOTAS_DIFERENCIA, ENUM_COLUMNS, DomainError, build_avisos, check_bound, check_enum,
    cop_del_movimiento,
)


NON_NEGATIVE = ["valor_total", "precio_cuota", "trm", "precio_cuota_dia", "monto_cop", "trm_dia"]


@pytest.mark.parametrize("tipo,monto_cop,trm_dia,expected", [
    ("retiro", 999, 1, (250 * 4200, 4200)),
    ("retiro", 0, 0, (250 * 4200, 4200)),
    ("aporte", 999, 3330, (999, 3330)),
])
def test_cop_of_a_movement(tipo, monto_cop, trm_dia, expected):
    assert cop_del_movimiento(tipo, 250, monto_cop, trm_dia, 4200) == expected


def movimientos(*cuotas):
    return [{"cuotas": c} for c in cuotas]


def historial(*cuotas_circ):
    return [{"cuotas_circ": c} for c in cuotas_circ]


def test_avisos_difference_is_tolerated_up_to_the_limit():
    assert AVISO_CUOTAS_DIFERENCIA == 0.01
    assert build_avisos(movimientos(0.01), historial(0)) == []
    assert [a["codigo"] for a in build_avisos(movimientos(0.011), historial(0))] == ["cuotas_inconsistentes"]
    assert [a["codigo"] for a in build_avisos(movimientos(), historial(0.011))] == ["cuotas_inconsistentes"]


def test_avisos_without_history_never_warn():
    assert build_avisos(movimientos(100), []) == []
    assert build_avisos([], []) == []


def test_avisos_sum_every_movement_and_compare_with_the_last_valuation_only():
    assert build_avisos(movimientos(60, 40, -10), historial(500, 200, 90)) == []
    avisos = build_avisos(movimientos(60, 40), historial(100, 100, 250))
    assert [a["codigo"] for a in avisos] == ["cuotas_inconsistentes"]
    assert "100,0000" in avisos[0]["mensaje"] and "250,0000" in avisos[0]["mensaje"]


@pytest.mark.parametrize("column,value,message", [
    ("monto", 0, "debe ser mayor que 0"),
    ("monto", -1, "debe ser mayor que 0"),
    *[(column, -1, "debe ser mayor o igual a 0") for column in NON_NEGATIVE],
])
def test_check_bound_rejects_values_outside_the_rule(column, value, message):
    with pytest.raises(DomainError) as error:
        check_bound(value, column)
    assert str(error.value) == message


def test_check_bound_accepts_the_edge_of_each_rule_and_ignores_unbounded_columns():
    check_bound(0.0001, "monto")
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
