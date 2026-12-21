import pytest

from app.domain import (
    AVISO_CUOTAS_DIFERENCIA, COLUMN_BOUNDS, ENUM_COLUMNS, DomainError, build_avisos, check_bound, check_enum,
    cop_del_movimiento,
)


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


def test_avisos_without_history_never_warn():
    assert build_avisos(100, None) == []
    assert build_avisos(0, None) == []


def test_avisos_compare_the_movement_total_with_the_last_valuation():
    assert build_avisos(90, 90) == []
    avisos = build_avisos(100, 250)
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


def test_shared_figures_have_one_definition():
    from app.domain import PRECIO_BASE, current_price, period_gain_pct, resolve_write_trm, share_pct

    assert current_price(None) == PRECIO_BASE
    assert current_price({"precio_cuota": 2.5}) == 2.5
    assert share_pct(25, 100) == 25 and share_pct(-5, 100) == 0 and share_pct(5, 0) == 0
    assert period_gain_pct(0, 10, 110) == pytest.approx(10.0)
    assert period_gain_pct(0, 10, 10) is None
    assert resolve_write_trm(4000, 3900) == 4000
    assert resolve_write_trm(None, 3900) == 3900
    with pytest.raises(DomainError, match="TRM"):
        resolve_write_trm(None, None)


@pytest.mark.parametrize("name", ["x\u202eevil", "a\u200bb", "ana\u2066"])
def test_names_with_format_characters_are_rejected(name):
    from app.domain import clean_name

    with pytest.raises(DomainError, match="control"):
        clean_name(name)


def test_names_are_stored_in_nfc_form():
    import unicodedata

    from app.domain import clean_name

    decomposed = unicodedata.normalize("NFD", "José")
    assert clean_name(decomposed) == "José" and len(clean_name(decomposed)) == 4


def test_every_type_and_action_has_its_flags_and_labels():
    from app.domain import ACCIONES, TIPO_FLAGS, TIPOS
    from app.messages import TIPO_LABELS, _PARTICIPANTE

    assert set(TIPO_FLAGS) == set(TIPOS) == set(TIPO_LABELS)
    assert set(_PARTICIPANTE) == set(ACCIONES)


def test_has_shares_uses_the_tolerance_edge():
    from app.domain import TOLERANCIA_CUOTAS, has_shares

    assert has_shares(TOLERANCIA_CUOTAS * 2) and not has_shares(TOLERANCIA_CUOTAS) and not has_shares(0)
