import datetime as dt

import pytest

from app.xlsx import _native_fecha

from .helpers import ADMIN, HIST_HEADER, MOV_HEADER, PART_HEADER, XLSX, aporte, assert_rechazado, db_all, db_rows, import_sheets, mov_sheet, xlsx_bytes

pytestmark = pytest.mark.team


@pytest.mark.parametrize("fecha", ["hola", "2026-13-45", "2026-02-30", "10/01/2026"])
def test_invalid_date_aborts_with_sheet_and_row(client, fecha):
    assert_rechazado(
        client, mov_sheet(["2026-01-01", "Ana", "aporte", 100, 1, 100, 400000, 4000],
                          [fecha, "Ana", "aporte", 100, 1, 100, 400000, 4000]),
        "movimientos fila 3", "'fecha'", "no es una fecha válida",
    )


def test_date_in_accepted_formats_is_normalized(client):
    r = import_sheets(client, {"participantes_config": [
        PART_HEADER,
        ["2026-01-10", "A", "agregar"],
        ["2026-01-10 08:30", "B", "agregar"],
        ["2026-01-10T08:30:15", "C", "agregar"],
        [dt.datetime(2026, 1, 10, 0, 0), "D", "agregar"],
        [dt.datetime(2026, 1, 10, 9, 5), "E", "agregar"],
        [dt.date(2026, 1, 11), "F", "agregar"],
    ]})
    assert r.status_code == 200
    fechas = {p["nombre"]: p["fecha"] for p in db_rows("participantes_config")}
    assert fechas == {
        "A": "2026-01-10", "B": "2026-01-10T08:30", "C": "2026-01-10T08:30:15",
        "D": "2026-01-10", "E": "2026-01-10T09:05", "F": "2026-01-11",
    }


def test_empty_required_cell_aborts_instead_of_storing_zero(client):
    assert_rechazado(client, mov_sheet(["2026-01-01", "Ana", "aporte", None, 1, 100, 400000, 4000]),
                     "movimientos fila 2", "'monto' está vacío")
    assert_rechazado(client, mov_sheet(["2026-01-01", "Ana", "aporte", 100, 1, None, 400000, 4000]),
                     "'cuotas' está vacío")
    assert_rechazado(client, {"historial_fondo": [HIST_HEADER, ["2026-01-01", 100, None, 100, 4000]]},
                     "historial_fondo fila 2", "'precio_cuota' está vacío")


def test_row_with_data_but_no_date_aborts_and_the_empty_one_is_skipped(client):
    assert_rechazado(client, {"participantes_config": [PART_HEADER, [None, "Ana", "agregar"]]},
                     "participantes_config fila 2", "'fecha' está vacío")

    r = import_sheets(client, {"participantes_config": [
        PART_HEADER, ["2026-01-01", "Ana", "agregar"], [None, None, None], ["  ", None, None],
    ]})
    assert r.status_code == 200
    assert len(db_rows("participantes_config")) == 1


@pytest.mark.parametrize("monto,fragmento", [(0, "debe ser mayor o igual a 0.01"), (0.009, "debe ser mayor o igual a 0.01"), (-5, "debe ser mayor o igual a 0.01")])
def test_monto_must_be_positive(client, monto, fragmento):
    assert_rechazado(client, mov_sheet(["2026-01-01", "Ana", "aporte", monto, 1, 100, 400000, 4000]),
                     "'monto'", fragmento)


@pytest.mark.parametrize("nombre,fragmento", [
    ("x" * 81, "no puede pasar de 80 caracteres"),
    ("Ana\nPérez", "no puede tener caracteres de control"),
])
def test_persona_and_nombre_are_validated_with_sheet_and_row(client, nombre, fragmento):
    assert_rechazado(client, mov_sheet(["2026-01-01", nombre, "aporte", 100, 1, 100, 400000, 4000]),
                     "movimientos fila 2", "'persona'", fragmento)
    assert_rechazado(client, {"participantes_config": [PART_HEADER, ["2026-01-01", nombre, "agregar"]]},
                     "participantes_config fila 2", "'nombre'", fragmento)


def test_persona_with_spaces_is_stored_trimmed(client):
    r = import_sheets(client, {
        **mov_sheet(["2026-01-01", "  Ana ", "aporte", 100, 1, 100, 400000, 4000]),
        "participantes_config": [PART_HEADER, ["2026-01-01", " Ana  ", "agregar"]],
    })
    assert r.status_code == 200
    data = db_all()
    assert data["movimientos"][0]["persona"] == "Ana"
    assert data["participantes_config"][0]["nombre"] == "Ana"


def test_aporte_without_cop_follows_the_same_rule_as_the_api(client):
    assert_rechazado(client, mov_sheet(["2026-01-01", "Ana", "aporte", 100, 1, 100, None, None]),
                     "movimientos fila 2", "Un aporte necesita un monto en COP mayor que 0")
    r = client.post("/api/movimiento", headers=ADMIN, json=aporte(monto_cop=0, trm_dia=0))
    assert r.status_code == 422
    assert r.json()["detail"] == "Un aporte necesita el monto en COP o la TRM aplicada, mayor que 0"


def test_retiro_above_balance_and_negative_balance_still_import(client):
    r = import_sheets(client, mov_sheet(
        ["2026-01-01", "Ana", "aporte", 100, 1, 100, 400000, 4000],
        ["2026-01-02", "Ana", "retiro", 500, 1, -500, None, None],
    ))
    assert r.status_code == 200
    assert [m["cuotas"] for m in db_rows("movimientos")] == [100, -500]


def test_import_responds_with_message(client):
    r = import_sheets(client, {
        "historial_fondo": [HIST_HEADER, ["2026-01-10", 400, 1.0, 400, 3300]],
        **mov_sheet(["2026-01-10", "Ana", "aporte", 100, 1.0, 100, 330000, 3300]),
        "participantes_config": [PART_HEADER, ["2026-01-10", "Ana", "agregar"]],
    })
    assert r.json() == {
        "ok": True,
        "message": "Importación completada: 1 valuación, 1 movimiento y 1 cambio de participantes",
    }


def test_export_with_retiro_total_and_datetimes_round_trips(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(fecha="2026-01-10 08:30:15"))
    client.post("/api/movimiento", headers=ADMIN, json=aporte(
        fecha="2026-01-11", tipo="retiro", monto_cop=0, retiro_total=True, fondo={"valor_total": 0},
    ))
    antes = db_all()

    export = client.get("/api/export").content
    r = client.post("/api/import", headers=ADMIN, files={"file": ("e.xlsx", export)})
    assert r.status_code == 200
    assert db_all() == antes
    assert antes["movimientos"][0]["fecha"] == "2026-01-10T08:30:15"


def test_excel_datetimes_keep_minutes_and_seconds_only_when_present(client):
    r = import_sheets(client, {"participantes_config": [
        PART_HEADER,
        [dt.datetime(2026, 1, 10, 0, 30), "A", "agregar"],
        [dt.datetime(2026, 1, 10, 0, 0, 7), "B", "agregar"],
        [dt.datetime(2026, 1, 10, 23, 59, 59), "C", "agregar"],
    ]})
    assert r.status_code == 200
    fechas = {p["nombre"]: p["fecha"] for p in db_rows("participantes_config")}
    assert fechas == {"A": "2026-01-10T00:30", "B": "2026-01-10T00:00:07", "C": "2026-01-10T23:59:59"}


def test_native_fecha_converts_plain_dates_and_leaves_text_alone():
    assert _native_fecha(dt.date(2026, 1, 11)) == "2026-01-11"
    assert _native_fecha("2026-01-11 08:30") == "2026-01-11 08:30"


def test_historial_row_without_date_aborts_with_sheet_and_row(client):
    assert_rechazado(client, {"historial_fondo": [HIST_HEADER, [None, 100, 1, 100, 4000]]},
                     "historial_fondo fila 2", "'fecha' está vacío")


def test_import_normalizes_tipo_and_rejects_unknown_values(client):
    ok = xlsx_bytes({"movimientos": [
        MOV_HEADER,
        ["2026-01-10", "Patico", " Aporte ", 100, 1.0, 100, 330000, 3300],
    ]})
    r = client.post("/api/import", headers=ADMIN,
                    files={"file": ("data.xlsx", ok, XLSX)})
    assert r.status_code == 200
    assert db_rows("movimientos")[0]["tipo"] == "aporte"

    malo = xlsx_bytes({"movimientos": [
        MOV_HEADER,
        ["2026-01-10", "Patico", "regalo", 100, 1.0, 100, 330000, 3300],
    ]})
    r = client.post("/api/import", headers=ADMIN,
                    files={"file": ("data.xlsx", malo, XLSX)})
    assert r.status_code == 400
    assert "fila 2" in r.json()["detail"]

    # El import inválido no debe haber borrado lo que ya estaba.
    assert len(db_rows("movimientos")) == 1


def test_aporte_without_cop_follows_the_same_rule_as_the_api(client):
    assert_rechazado(client, mov_sheet(["2026-01-01", "Ana", "aporte", 100, 1, 100, None, None]),
                     "movimientos fila 2", "Un aporte necesita un monto en COP mayor que 0")
    r = client.post("/api/movimiento", headers=ADMIN, json=aporte(monto_cop=0, trm_dia=0))
    assert r.status_code == 422
    assert r.json()["detail"] == "Un aporte necesita el monto en COP o la TRM aplicada, mayor que 0"


def test_retiro_above_balance_and_negative_balance_still_import(client):
    r = import_sheets(client, mov_sheet(
        ["2026-01-01", "Ana", "aporte", 100, 1, 100, 400000, 4000],
        ["2026-01-02", "Ana", "retiro", 500, 1, -500, None, None],
    ))
    assert r.status_code == 200
    assert [m["cuotas"] for m in db_rows("movimientos")] == [100, -500]


def test_import_responds_with_message(client):
    r = import_sheets(client, {
        "historial_fondo": [HIST_HEADER, ["2026-01-10", 400, 1.0, 400, 3300]],
        **mov_sheet(["2026-01-10", "Ana", "aporte", 100, 1.0, 100, 330000, 3300]),
        "participantes_config": [PART_HEADER, ["2026-01-10", "Ana", "agregar"]],
    })
    assert r.json() == {
        "ok": True,
        "message": "Importación completada: 1 valuación, 1 movimiento y 1 cambio de participantes",
    }


def test_export_with_retiro_total_and_datetimes_round_trips(client):
    client.post("/api/movimiento", headers=ADMIN, json=aporte(fecha="2026-01-10 08:30:15"))
    client.post("/api/movimiento", headers=ADMIN, json=aporte(
        fecha="2026-01-11", tipo="retiro", monto_cop=0, retiro_total=True, fondo={"valor_total": 0},
    ))
    antes = db_all()

    export = client.get("/api/export").content
    r = client.post("/api/import", headers=ADMIN, files={"file": ("e.xlsx", export)})
    assert r.status_code == 200
    assert db_all() == antes
    assert antes["movimientos"][0]["fecha"] == "2026-01-10T08:30:15"


def test_excel_datetimes_keep_minutes_and_seconds_only_when_present(client):
    r = import_sheets(client, {"participantes_config": [
        PART_HEADER,
        [dt.datetime(2026, 1, 10, 0, 30), "A", "agregar"],
        [dt.datetime(2026, 1, 10, 0, 0, 7), "B", "agregar"],
        [dt.datetime(2026, 1, 10, 23, 59, 59), "C", "agregar"],
    ]})
    assert r.status_code == 200
    fechas = {p["nombre"]: p["fecha"] for p in db_rows("participantes_config")}
    assert fechas == {"A": "2026-01-10T00:30", "B": "2026-01-10T00:00:07", "C": "2026-01-10T23:59:59"}


def test_native_fecha_converts_plain_dates_and_leaves_text_alone():
    assert _native_fecha(dt.date(2026, 1, 11)) == "2026-01-11"
    assert _native_fecha("2026-01-11 08:30") == "2026-01-11 08:30"


def test_historial_row_without_date_aborts_with_sheet_and_row(client):
    assert_rechazado(client, {"historial_fondo": [HIST_HEADER, [None, 100, 1, 100, 4000]]},
                     "historial_fondo fila 2", "'fecha' está vacío")


def test_import_normalizes_tipo_and_rejects_unknown_values(client):
    ok = xlsx_bytes({"movimientos": [
        MOV_HEADER,
        ["2026-01-10", "Patico", " Aporte ", 100, 1.0, 100, 330000, 3300],
    ]})
    r = client.post("/api/import", headers=ADMIN,
                    files={"file": ("data.xlsx", ok, XLSX)})
    assert r.status_code == 200
    assert db_rows("movimientos")[0]["tipo"] == "aporte"

    malo = xlsx_bytes({"movimientos": [
        MOV_HEADER,
        ["2026-01-10", "Patico", "regalo", 100, 1.0, 100, 330000, 3300],
    ]})
    r = client.post("/api/import", headers=ADMIN,
                    files={"file": ("data.xlsx", malo, XLSX)})
    assert r.status_code == 400
    assert "fila 2" in r.json()["detail"]

    # El import inválido no debe haber borrado lo que ya estaba.
    assert len(db_rows("movimientos")) == 1


def test_import_rejects_aporte_without_monto_cop(client):
    content = xlsx_bytes({"movimientos": [
        MOV_HEADER,
        ["2026-01-10", "Patico", "aporte", 100, 1.0, 100, 330000, 3300],
        ["2026-01-11", "Patico", "aporte", 50, 1.0, 50, None, None],
    ]})
    r = client.post("/api/import", headers=ADMIN,
                    files={"file": ("data.xlsx", content, XLSX)})
    assert r.status_code == 400
    assert "fila 3" in r.json()["detail"]
    assert "monto en COP" in r.json()["detail"]


def test_import_rejects_non_finite_cells(client):
    # float("inf") funciona: una celda con ese texto entraba a la DB por la vía del import.
    content = xlsx_bytes({"movimientos": [
        ["fecha", "persona", "tipo", "monto", "cuotas"],
        ["2026-01-10", "Patico", "aporte", "inf", 100],
    ]})
    r = client.post("/api/import", headers=ADMIN,
                    files={"file": ("data.xlsx", content, XLSX)})
    assert r.status_code == 400
    assert "finito" in r.json()["detail"]
    assert db_rows("movimientos") == []


def test_import_accepts_google_sheet_aliases(client):
    content = xlsx_bytes({
        "historial_fondo": [
            ["fecha", "valor_total_usd", "precio_cuota_usd", "cuotas_en_circulacion", "trm"],
            ["2026-01-10", 100, 1, 100, 4000],
        ],
        "movimientos": [
            ["fecha", "persona", "tipo", "monto_usd", "cuotas", "valor_pesos", "trm"],
            ["2026-01-10", "Ana", "aporte", 100, 100, 400000, 4000],
        ],
    })
    r = client.post("/api/import", headers=ADMIN,
                    files={"file": ("data.xlsx", content, XLSX)})
    assert r.status_code == 200
    data = db_all()
    assert data["historial"][0]["valor_total"] == 100
    assert data["movimientos"][0]["monto_cop"] == 400000
    assert data["movimientos"][0]["trm_dia"] == 4000
