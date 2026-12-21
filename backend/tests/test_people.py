import pytest

from app.domain import TOLERANCIA_CUOTAS, DomainError
from app.participants import participant_state
from app.people import same_name, active_names, hidden_names, resolve_action, resolve_active, visible_names


def event(fecha, nombre, accion):
    return {"fecha": fecha, "nombre": nombre, "accion": accion}


def movement(persona, tipo, cuotas, fecha):
    return {"persona": persona, "tipo": tipo, "cuotas": cuotas, "fecha": fecha}


def test_the_latest_action_by_date_wins_whatever_the_row_order():
    log = [event("2026-01-05", "Ana", "quitar"), event("2026-01-01", "Ana", "agregar"), event("2026-01-03", "Beto", "agregar")]
    assert active_names(log) == ["Beto"]


def test_a_participant_can_come_back_after_leaving():
    log = [event("2026-01-01", "Ana", "agregar"), event("2026-01-02", "Ana", "quitar"), event("2026-01-03", "Ana", "agregar")]
    assert active_names(log) == ["Ana"]


def test_hiding_is_undone_by_a_later_show_even_if_the_log_arrives_unsorted():
    log = [event("2026-02-01", "Ana", "mostrar"), event("2026-01-01", "Ana", "agregar"), event("2026-01-15", "Ana", "ocultar")]
    assert hidden_names(log) == set()


def test_visible_names_include_removed_people_with_movements_once_and_skip_hidden_ones():
    log = [event("2026-01-01", "Ana", "agregar"), event("2026-01-01", "Beto", "agregar"), event("2026-01-02", "Beto", "ocultar"),
           event("2026-01-03", "Cata", "agregar"), event("2026-01-04", "Cata", "quitar")]
    movs = [movement("Ana", "aporte", 1, "2026-01-01"), movement("Cata", "aporte", 1, "2026-01-01"), movement("Beto", "aporte", 1, "2026-01-01")]
    assert visible_names(log, movs) == ["Ana", "Cata"]


def test_resolve_helpers_match_names_case_insensitively():
    log = [event("2026-01-01", "Ana", "agregar"), event("2026-01-02", "Beto", "agregar"), event("2026-01-03", "Beto", "quitar")]
    assert resolve_active("ANA", log) == "Ana"
    with pytest.raises(DomainError, match="Beto no es un participante activo"):
        resolve_active("Beto", log)
    assert resolve_action("beto", "mostrar", log, []) == "Beto"
    assert resolve_action("Nuevo", "agregar", log, []) == "Nuevo"
    with pytest.raises(DomainError, match="Ya existe el participante Beto"):
        resolve_action("BETO", "agregar", log, [])
    with pytest.raises(DomainError, match="Ya existe el participante Dora"):
        resolve_action("dora", "agregar", log, ["Dora"])


class TestEstado:
    def test_new_active_and_closed(self):
        assert participant_state([])["estado"] == "nuevo"
        assert participant_state([movement("A", "aporte", 100, "2026-01-02")])["estado"] == "activo"
        closed = participant_state([movement("A", "aporte", 100, "2026-01-02"), movement("A", "retiro", -100, "2026-01-05")])
        assert closed["estado"] == "cerrado"
        assert closed["ultimo_retiro"] == "2026-01-05"

    def test_counts_contributions_and_takes_the_first_date_whatever_the_row_order(self):
        estado = participant_state([movement("A", "aporte", 1, "2026-03-01"), movement("A", "aporte", 1, "2026-01-01")])
        assert (estado["aportes"], estado["desde"]) == (2, "2026-01-01")

    def test_the_share_tolerance_is_the_boundary(self):
        at = participant_state([movement("A", "aporte", TOLERANCIA_CUOTAS, "2026-01-01")])
        above = participant_state([movement("A", "aporte", TOLERANCIA_CUOTAS * 1.1, "2026-01-01")])
        assert (at["estado"], above["estado"]) == ("cerrado", "activo")

    def test_a_single_movement_that_leaves_zero_shares_is_closed_not_new(self):
        assert participant_state([movement("A", "retiro", 0, "2026-01-01")])["estado"] == "cerrado"


def test_an_exact_name_wins_over_a_case_variant():
    log = [event("2026-01-01", "Ana", "agregar"), event("2026-01-01", "ana", "agregar")]
    assert resolve_active("ana", log) == "ana"
    assert resolve_active("Ana", log) == "Ana"
    assert resolve_active("ANA", log) == "Ana"



def test_full_width_and_composed_forms_are_the_same_name():
    assert same_name("Ana", "\uff21na")
    assert same_name("Strau\u00df", "STRAUSS")
    assert not same_name("Ana", "Anna")
