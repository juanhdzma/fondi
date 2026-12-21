import io

import pytest
from openpyxl import load_workbook

from app.db import get_conn, insert_row
from app.xlsx import build_workbook

from .helpers import ADMIN, HIST_HEADER, MOV_HEADER, XLSX, db_all, db_rows, xlsx_bytes

EVIL_NAMES = ["=1+1", '=HYPERLINK("http://e.com","x")', "+cmd|' /C calc'!A0", "-2+3", "@SUM(1)"]


def test_export_xlsx(client):
    client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-01", "nombre": "Patico", "accion": "agregar"})
    client.post("/api/movimiento", headers=ADMIN, json={
        "fecha": "2026-01-10T00:00", "persona": "Patico", "tipo": "aporte",
        "monto": 100, "monto_cop": 330000, "trm_dia": 3300,
        "fondo": {"valor_total": 100, "trm": 3300},
    })

    r = client.get("/api/export")
    assert r.status_code == 200
    assert r.headers["content-type"] == XLSX

    wb = load_workbook(io.BytesIO(r.content))
    assert wb.sheetnames == ["historial_fondo", "movimientos", "participantes_config"]
    rows = list(wb["movimientos"].iter_rows(values_only=True))
    assert rows[0] == ("fecha", "persona", "tipo", "monto", "precio_cuota_dia", "cuotas", "monto_cop", "trm_dia")
    assert rows[1] == ("2026-01-10", "Patico", "aporte", 100, 1, 100, 330000, 3300)
    assert all(isinstance(v, (int, float)) for v in rows[1][3:])


def test_import_requires_auth(client):
    content = xlsx_bytes({"movimientos": [MOV_HEADER]})
    client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-01", "nombre": "Viejo", "accion": "agregar"})
    r = client.post("/api/import", files={"file": ("data.xlsx", content, XLSX)})
    assert r.status_code == 401
    assert [p["nombre"] for p in db_rows("participantes_config")] == ["Viejo"]


def test_import_replaces_existing_data(client):
    client.post("/api/participante", headers=ADMIN,
                json={"fecha": "2026-01-01T00:00", "nombre": "Viejo", "accion": "agregar"})

    content = xlsx_bytes({
        "historial_fondo": [
            HIST_HEADER,
            ["2026-01-10", 400, 1.0, 400, 3300],
        ],
        "movimientos": [
            MOV_HEADER,
            ["2026-01-10T00:00", "Patico", "aporte", 100, 1.0, 100, 330000, 3300],
        ],
        "participantes_config": [
            ["fecha", "nombre", "accion"],
            ["2026-01-10T00:00", "Patico", "agregar"],
        ],
    })

    r = client.post("/api/import", headers=ADMIN,
                     files={"file": ("data.xlsx", content, XLSX)})
    assert r.status_code == 200
    assert "counts" not in r.json()

    data = db_all()
    assert len(data["historial"]) == 1
    assert len(data["movimientos"]) == 1
    assert data["participantes_config"] == [{"fecha": "2026-01-10", "nombre": "Patico", "accion": "agregar"}]


def test_import_invalid_file_keeps_previous_data(client):
    client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-01", "nombre": "Viejo", "accion": "agregar"})

    r = client.post("/api/import", headers=ADMIN, files={"file": ("data.xlsx", b"not an xlsx", XLSX)})

    assert r.status_code == 400
    assert r.json()["detail"] == "Archivo xlsx inválido"
    assert [p["nombre"] for p in db_rows("participantes_config")] == ["Viejo"]


def test_reimported_export_leaves_the_db_unchanged(client):
    # El export es el único backup que sale de la máquina: tiene que poder volver a entrar
    # tal cual, incluida la validación de columnas requeridas del import.
    client.post("/api/participante", headers=ADMIN,
                json={"fecha": "2026-01-10T00:00", "nombre": "Patico", "accion": "agregar"})
    r = client.post("/api/movimiento", headers=ADMIN, json={
        "fecha": "2026-01-10T00:00", "persona": "Patico", "tipo": "aporte",
        "monto": 100, "monto_cop": 330000, "trm_dia": 3300,
        "fondo": {"valor_total": 100, "trm": 3300},
    })
    assert r.status_code == 201

    antes = db_all()
    export = client.get("/api/export").content

    r = client.post("/api/import", headers=ADMIN,
                    files={"file": ("fondi-export.xlsx", export, XLSX)})
    assert r.status_code == 200
    assert db_all() == antes


def test_import_rejects_oversized_file(client):
    grande = b"x" * (6 * 1024 * 1024)
    r = client.post("/api/import", headers=ADMIN,
                    files={"file": ("data.xlsx", grande, XLSX)})
    assert r.status_code == 413


def test_export_stores_formula_names_as_text(client):
    for i, name in enumerate(EVIL_NAMES):
        client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-01", "nombre": name, "accion": "agregar"})
        client.post("/api/movimiento", headers=ADMIN, json={
            "fecha": "2026-01-02", "persona": name, "tipo": "aporte", "monto": 10, "monto_cop": 33000,
            "trm_dia": 3300, "fondo": {"valor_total": 10 * (i + 1), "trm": 3300},
        })
    before = db_all()
    raw = client.get("/api/export").content

    wb = load_workbook(io.BytesIO(raw))
    for sheet in ("participantes_config", "movimientos"):
        for row in wb[sheet].iter_rows(min_row=2):
            assert row[1].data_type == "s" and row[1].value in EVIL_NAMES

    assert client.post("/api/import", headers=ADMIN, files={"file": ("e.xlsx", raw, XLSX)}).status_code == 200
    after = db_all()
    assert after["participantes_config"] == before["participantes_config"]
    assert after["movimientos"] == before["movimientos"]
    assert [m["persona"] for m in after["movimientos"]] == EVIL_NAMES


def test_build_workbook_writes_every_row_in_order_and_every_text_cell_as_text():
    rows = [{"fecha": f"2026-01-0{i}", "nombre": name, "accion": "agregar"} for i, name in enumerate(EVIL_NAMES, start=1)]

    sheet = load_workbook(build_workbook([], [], rows))["participantes_config"]

    assert [c.value for c in sheet["B"][1:]] == EVIL_NAMES
    assert [c.value for c in sheet["A"][1:]] == [r["fecha"] for r in rows]
    assert all(c.data_type == "s" for column in ("A", "B", "C") for c in sheet[column][1:])
    assert [c.value for c in sheet[1]] == ["fecha", "nombre", "accion"]


def test_the_export_is_offered_as_a_named_download(client):
    r = client.get("/api/export")
    assert r.headers["content-disposition"] == "attachment; filename=fondi-export.xlsx"


@pytest.mark.parametrize("value", [1636.3636363636365, 0.1 + 0.2, 1 / 3 * 1e6, 123456789.12345678])
def test_the_xlsx_round_trip_keeps_floats_within_fifteen_significant_digits(client, value):
    with get_conn() as conn:
        insert_row(conn, "historial_fondo", {
            "fecha": "2026-01-02", "valor_total": value, "precio_cuota": 1.0, "cuotas_circ": value, "trm": 4000,
        })
    before = db_all()["historial"][0]

    r = client.post("/api/import", headers=ADMIN, files={"file": ("e.xlsx", client.get("/api/export").content)})

    after = db_all()["historial"][0]
    assert r.status_code == 200
    assert after["valor_total"] == pytest.approx(before["valor_total"], rel=1e-14)
    assert after["cuotas_circ"] == pytest.approx(before["cuotas_circ"], rel=1e-14)


def test_an_export_after_a_withdrawal_that_empties_the_fund_imports_again(client):
    client.post("/api/participante", headers=ADMIN, json={"fecha": "2026-01-01T00:00", "nombre": "Ana", "accion": "agregar"})
    steps = [
        ("/api/movimiento", {"fecha": "2026-01-02T00:00", "persona": "Ana", "tipo": "aporte", "monto": 2871.68, "monto_cop": 9476544, "trm_dia": 3300, "fondo": {"valor_total": 4261.57, "trm": 3300}}),
        ("/api/movimiento", {"fecha": "2026-01-03T00:00", "persona": "Ana", "tipo": "aporte", "monto": 1826.22, "monto_cop": 6026526, "trm_dia": 3300, "fondo": {"valor_total": 6171.40, "trm": 3300}}),
        ("/api/fondo", {"fecha": "2026-01-04T00:00", "valor_total": 11356.61, "trm": 3300}),
        ("/api/movimiento", {"fecha": "2026-01-05T00:00", "persona": "Ana", "tipo": "retiro", "monto": 11356.61, "monto_cop": 0, "trm_dia": 0, "fondo": {"valor_total": 0, "trm": 3300}}),
    ]
    for path, body in steps:
        assert client.post(path, headers=ADMIN, json=body).status_code == 201

    assert [row["cuotas_circ"] for row in db_rows("historial_fondo")][-1] == 0
    assert client.post("/api/import", headers=ADMIN, files={"file": ("x.xlsx", client.get("/api/export").content, XLSX)}).status_code == 200
