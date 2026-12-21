import datetime as dt

import pytest

from app.db import TABLES
from app.domain import COLUMN_BOUNDS, ENUM_COLUMNS
from app.xlsx import REQUIRED_COLUMNS

from .helpers import HIST_HEADER, MOV_HEADER, PART_HEADER, assert_db_empty, assert_rechazado, db_rows, import_sheets, mov_sheet

HISTORIAL_ROW = ["2026-01-01", 100, 1, 100, 4000]
RETIRO_ROW = ["2026-01-01", "Ana", "retiro", 10, 1, -10, 0, 0]
NON_NEGATIVE = [column for column, bound in COLUMN_BOUNDS.items() if "ge" in bound and bound["ge"] == 0]


def sheet_with(column, value):
    sheet = "historial_fondo" if column in TABLES["historial_fondo"] else "movimientos"
    header, row = (HIST_HEADER, HISTORIAL_ROW) if sheet == "historial_fondo" else (MOV_HEADER, RETIRO_ROW)
    row = [value if name == column else cell for name, cell in zip(header, row)]
    return {sheet: [header, row]}


@pytest.mark.parametrize("column", NON_NEGATIVE)
def test_negative_values_are_rejected_in_every_column_that_forbids_them(client, column):
    assert_rechazado(client, sheet_with(column, -1), f"'{column}' debe ser mayor o igual a 0")
    assert_db_empty(client)


@pytest.mark.parametrize("column", NON_NEGATIVE)
def test_zero_is_accepted_in_every_non_negative_column(client, column):
    assert import_sheets(client, sheet_with(column, 0)).status_code == 200


VALID_ROWS = {
    "historial_fondo": ["2026-01-01", 100, 1, 100, 4000],
    "movimientos": ["2026-01-01", "Ana", "retiro", 10, 1, -10, 0, 0],
    "participantes_config": ["2026-01-01", "Ana", "agregar"],
}


@pytest.mark.parametrize("sheet,column", [(s, c) for s, columns in REQUIRED_COLUMNS.items() for c in columns])
def test_a_sheet_without_a_required_column_is_rejected_and_stores_nothing(client, sheet, column):
    header = list(TABLES[sheet])
    row = VALID_ROWS[sheet]
    position = header.index(column)
    sheets = {sheet: [header[:position] + header[position + 1:], row[:position] + row[position + 1:]]}

    assert_rechazado(client, sheets, f"{sheet}: faltan columnas requeridas ({column})")
    assert_db_empty(client)


def test_a_blank_text_cell_in_an_optional_number_column_counts_as_zero(client):
    r = import_sheets(client, mov_sheet(["2026-01-01", "Ana", "retiro", 10, 1, -10, "  ", " "]))

    assert r.status_code == 200
    movimiento = db_rows("movimientos")[0]
    assert (movimiento["monto_cop"], movimiento["trm_dia"]) == (0, 0)


def test_a_text_that_is_not_a_number_is_rejected_with_the_cell(client):
    assert_rechazado(client, mov_sheet(["2026-01-01", "Ana", "retiro", "diez", 1, -10, 0, 0]),
                     "movimientos fila 2", "'monto' no es un número ('diez')")


@pytest.mark.parametrize("column,value", [("tipo", "regalo"), ("accion", "borrar")])
def test_unknown_enum_values_list_the_valid_options(client, column, value):
    if column == "tipo":
        sheets = mov_sheet(["2026-01-01", "Ana", value, 10, 1, -10, 0, 0])
    else:
        sheets = {"participantes_config": [PART_HEADER, ["2026-01-01", "Ana", value]]}

    r = assert_rechazado(client, sheets, "fila 2", f"'{column}' debe ser uno de estos valores")
    assert ", ".join(ENUM_COLUMNS[column]) in r.json()["detail"]



@pytest.mark.parametrize("sheet", ["historial_fondo", "movimientos"])
def test_a_future_date_is_rejected_with_its_sheet_and_row(client, sheet, today):
    today("2026-06-15")
    tomorrow = "2026-06-15T12:01"
    row = ([tomorrow, *HISTORIAL_ROW[1:]], HIST_HEADER) if sheet == "historial_fondo" else ([tomorrow, *RETIRO_ROW[1:]], MOV_HEADER)

    assert_rechazado(client, {sheet: [row[1], row[0]]}, f"{sheet} fila 2", "'fecha' no puede ser una fecha futura")
    assert_db_empty(client)


def test_a_formula_cell_has_no_cached_value_so_it_never_imports_as_text_or_as_the_formula(client):
    assert_rechazado(client, mov_sheet(["2026-01-10", "Ana", "aporte", "=1+1", 1, 100, 400000, 4000]), "movimientos fila 2", "'monto' está vacío")


@pytest.mark.parametrize("tipo, cuotas, sign", [("retiro", 5, "positivas"), ("retiro", 1e-9, "positivas"), ("aporte", -5, "negativas"), ("aporte", -1e-9, "negativas")])
def test_a_row_whose_shares_have_the_wrong_sign_for_its_type_is_rejected(client, tipo, cuotas, sign):
    row = ["2026-01-01", "Ana", tipo, 10, 1, cuotas, 4000, 4000]
    assert_rechazado(client, mov_sheet(row), "movimientos fila 2", f"no puede tener cuotas {sign}")
    assert_db_empty(client)


@pytest.mark.parametrize("tipo, cuotas", [("retiro", 0), ("retiro", -5), ("aporte", 0), ("aporte", 5)])
def test_the_matching_or_zero_sign_is_accepted(client, tipo, cuotas):
    assert import_sheets(client, mov_sheet(["2026-01-01", "Ana", tipo, 10, 1, cuotas, 4000, 4000])).status_code == 200


def test_the_current_minute_is_accepted_and_the_next_one_is_not(client, today):
    today("2026-06-15")
    assert import_sheets(client, {"historial_fondo": [HIST_HEADER, ["2026-06-15T12:00", *HISTORIAL_ROW[1:]]]}).status_code == 200
    assert_rechazado(client, {"historial_fondo": [HIST_HEADER, ["2026-06-15T12:01", *HISTORIAL_ROW[1:]]]}, "'fecha' no puede ser una fecha futura")


def test_a_sheet_with_a_repeated_column_is_rejected_instead_of_keeping_the_last_value(client):
    header = ["fecha", "persona", "tipo", "monto", "cuotas", "monto", "monto_cop"]
    sheets = {"movimientos": [header, ["2026-01-01", "Ana", "aporte", 10, 10, 5, 40000]]}

    assert_rechazado(client, sheets, "hay columnas repetidas (monto)")
    assert_db_empty(client)
