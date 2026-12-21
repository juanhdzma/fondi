import io

import pytest

from openpyxl import Workbook

from app.db import fetch_all, get_conn, insert_row
from app.figures import daily_snapshots

ADMIN = {"X-Admin-Key": "s3cret"}
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

MOV_HEADER = ["fecha", "persona", "tipo", "monto", "precio_cuota_dia", "cuotas", "monto_cop", "trm_dia"]
HIST_HEADER = ["fecha", "valor_total", "precio_cuota", "cuotas_circ", "trm"]


PART_HEADER = ["fecha", "nombre", "accion"]


def mov_sheet(*rows):
    return {"movimientos": [MOV_HEADER, *rows]}


def assert_rechazado(client, sheets, *fragmentos):
    r = import_sheets(client, sheets)
    assert r.status_code == 400
    for fragmento in fragmentos:
        assert fragmento in r.json()["detail"]
    return r


def aporte(**over):
    monto, trm_dia = over.get("monto", 100), over.get("trm_dia", 3300)
    numbers = isinstance(monto, (int, float)) and isinstance(trm_dia, (int, float))
    coherent = numbers and 0 < monto and 0 <= trm_dia and monto * trm_dia < 1e15
    return {
        "fecha": "2026-01-10T00:00", "persona": "Ana", "tipo": "aporte",
        "monto": monto, "monto_cop": monto * trm_dia if coherent else 330000, "trm_dia": trm_dia,
        "fondo": {"valor_total": 100, "trm": 3300}, **over,
    }


def retiro(**over):
    return aporte(**{"tipo": "retiro", "monto_cop": 0, "trm_dia": 0, "fondo": {"valor_total": 0, "trm": 3300}, **over})


def xlsx_bytes(sheets):
    wb = Workbook()
    wb.remove(wb.active)
    for name, rows in sheets.items():
        ws = wb.create_sheet(name)
        for row in rows:
            ws.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def import_sheets(client, sheets):
    return client.post("/api/import", headers=ADMIN, files={"file": ("data.xlsx", xlsx_bytes(sheets), XLSX)})


def insert_raw_movement(cuotas, persona="Ana", fecha="2026-01-10T00:00"):
    with get_conn() as conn:
        insert_row(conn, "movimientos", {
            "fecha": fecha, "persona": persona, "tipo": "aporte", "monto": 1, "precio_cuota_dia": 1,
            "cuotas": cuotas, "monto_cop": 4000, "trm_dia": 4000,
        })
        insert_row(conn, "historial_fondo", {"fecha": fecha, "valor_total": 1, "precio_cuota": 1, "cuotas_circ": cuotas, "trm": 4000})


def with_ids(rows):
    return [{**row, "id": index + 1} for index, row in enumerate(rows)]


def db_rows(table):
    return [{k: v for k, v in row.items() if k != "id"} for row in fetch_all()[table]]


def db_all():
    return {
        "historial": daily_snapshots(db_rows("historial_fondo")),
        "movimientos": db_rows("movimientos"),
        "participantes_config": db_rows("participantes_config"),
    }


def assert_db_empty(client=None):
    data = db_all()
    assert (data["historial"], data["movimientos"], data["participantes_config"]) == ([], [], [])


def assert_same(actual, expected, path="result"):
    if isinstance(expected, dict):
        assert expected.keys() <= actual.keys(), path
        for key in expected:
            assert_same(actual[key], expected[key], f"{path}.{key}")
    elif isinstance(expected, list):
        assert len(actual) == len(expected), path
        for index, (a, e) in enumerate(zip(actual, expected)):
            assert_same(a, e, f"{path}[{index}]")
    elif isinstance(expected, float):
        assert actual == pytest.approx(expected, rel=1e-9, abs=1e-9), path
    else:
        assert actual == expected, path


def verify(c, ip, key="no"):
    return c.post("/api/auth/verify", headers={"X-Admin-Key": key, "X-Forwarded-For": ip}).status_code


def backup_names(tmp_path, kind):
    return sorted(p.name for p in tmp_path.glob(f"t.db.*.{kind}.bak"))
