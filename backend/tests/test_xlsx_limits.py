import io
import re
import time
import zipfile

import pytest
from openpyxl import Workbook

from app import config, xlsx
from app.xlsx import InvalidWorkbook, parse_workbook

from .helpers import ADMIN, HIST_HEADER, XLSX, db_rows, xlsx_bytes

HEADER = ["fecha", "persona", "tipo", "monto", "cuotas"]


def sheet_with_far_cell(cell):
    wb = Workbook()
    wb.active.title = "movimientos"
    wb.active[cell] = "x"
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def rewrite_sheet_xml(content, rewrite):
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(content)) as source, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as target:
        for info in source.infolist():
            data = source.read(info.filename)
            target.writestr(info.filename, rewrite(data) if info.filename.endswith("sheet1.xml") else data)
    return out.getvalue()


def with_rows(rows, keep_dimension):
    base = xlsx_bytes({"movimientos": [HEADER, ["2026-01-01", "Ana", "retiro", 1, -1]]})

    def rewrite(data):
        if not keep_dimension:
            data = re.sub(rb"<dimension[^>]*/>", b"", data)
        head = data[: data.index(b"<sheetData>") + 11]
        return head + b"<row><c><v>1</v></c></row>" * rows + b"</sheetData></worksheet>"

    return rewrite_sheet_xml(base, rewrite)


def post_import(client, content):
    return client.post("/api/import", headers=ADMIN, files={"file": ("b.xlsx", content, XLSX)})


def test_a_tiny_file_with_a_far_away_cell_is_rejected_without_materializing_the_range(client):
    content = sheet_with_far_cell("XFD1048576")
    assert len(content) < 10_000

    r = post_import(client, content)

    assert r.status_code == 400
    assert r.json()["detail"] == "La hoja 'movimientos' supera el máximo de 60.000 filas"
    assert db_rows("movimientos") == []


def test_a_far_away_column_is_rejected_by_the_column_limit(client):
    r = post_import(client, sheet_with_far_cell("XFD1"))

    assert r.status_code == 400
    assert r.json()["detail"] == "La hoja 'movimientos' supera el máximo de 30 columnas"


def test_the_limits_are_inclusive(monkeypatch):
    monkeypatch.setattr(xlsx, "MAX_XLSX_ROWS", 2)
    monkeypatch.setattr(xlsx, "MAX_XLSX_COLUMNS", 5)
    ok = {"movimientos": [HEADER, ["2026-01-01", "Ana", "retiro", 1, -1]]}
    assert len(parse_workbook(xlsx_bytes(ok))["movimientos"]) == 1

    with pytest.raises(InvalidWorkbook, match="2 filas"):
        parse_workbook(xlsx_bytes({"movimientos": [*ok["movimientos"], ["2026-01-02", "Ana", "retiro", 1, -1]]}))
    with pytest.raises(InvalidWorkbook, match="5 columnas"):
        parse_workbook(xlsx_bytes({"movimientos": [[*HEADER, "extra"], ["2026-01-01", "Ana", "retiro", 1, -1, 1]]}))


def test_rows_beyond_the_limit_are_cut_off_when_the_file_declares_no_dimension(monkeypatch):
    monkeypatch.setattr(xlsx, "MAX_XLSX_ROWS", 50)

    with pytest.raises(InvalidWorkbook, match="50 filas"):
        parse_workbook(with_rows(51, keep_dimension=False))


def test_a_dimension_that_hides_the_real_rows_still_hits_the_row_limit():
    with pytest.raises(InvalidWorkbook, match="60.000 filas"):
        parse_workbook(with_rows(200_000, keep_dimension=True))


def with_dimension(ref, data_rows=9):
    rows = [HEADER, *[[f"2026-{1 + (day - 1) // 28:02d}-{(day - 1) % 28 + 1:02d}", "Ana", "retiro", 1, -1] for day in range(1, data_rows + 1)]]
    base = xlsx_bytes({"movimientos": rows})
    return rewrite_sheet_xml(base, lambda data: re.sub(rb'<dimension ref="[^"]*"\s*/>', f'<dimension ref="{ref}"/>'.encode(), data))


@pytest.mark.parametrize("ref", ["A1:E2", "A1:C2", "A1"])
def test_a_dimension_smaller_than_the_data_never_drops_rows_silently(ref):
    assert len(parse_workbook(with_dimension(ref))["movimientos"]) == 9


def test_sheet_limits_apply_to_every_sheet():
    wb = Workbook()
    wb.active.title = "historial_fondo"
    wb.active.append(HIST_HEADER)
    wb.create_sheet("participantes_config")["XFD1048576"] = "x"
    buf = io.BytesIO()
    wb.save(buf)

    with pytest.raises(InvalidWorkbook, match="La hoja 'participantes_config' supera"):
        parse_workbook(buf.getvalue())


def zip_bomb(rows):
    base = xlsx_bytes({"movimientos": [HEADER, ["2026-01-01", "Ana", "retiro", 1, -1]]})

    def rewrite(data):
        head = data[: data.index(b"<sheetData>") + 11]
        return head + b"<row><c><v>1</v></c></row>" * rows + b"</sheetData></worksheet>"

    return rewrite_sheet_xml(base, rewrite)


def test_zip_bomb_small_compressed_and_huge_decompressed_is_rejected(client):
    bomb = zip_bomb(1_000_000)
    assert len(bomb) < config.MAX_IMPORT_BYTES

    r = post_import(client, bomb)

    assert r.status_code == 400
    assert r.json()["detail"] == "El archivo descomprimido supera el máximo de 20 MB"
    assert db_rows("movimientos") == []


def test_uncompressed_size_limit_is_checked_before_loading_the_workbook(monkeypatch):
    monkeypatch.setattr(xlsx, "load_workbook", lambda *a, **k: pytest.fail("no debía cargar el libro"))

    with pytest.raises(InvalidWorkbook, match="descomprimido"):
        parse_workbook(zip_bomb(1_000_000))


def test_parse_workbook_accepts_a_normal_xlsx_and_rejects_a_corrupt_zip():
    assert parse_workbook(xlsx_bytes({"historial_fondo": [HIST_HEADER, ["2026-01-01", 1, 1, 1, 3300]]}))["historial_fondo"]
    with pytest.raises(InvalidWorkbook, match="inválido"):
        parse_workbook(b"PK\x03\x04basura")


def test_a_sheet_that_declares_xml_entities_is_rejected(client):
    base = xlsx_bytes({"movimientos": [HEADER, ["2026-01-01", "Ana", "retiro", 1, -1]]})
    doctype = b'<!DOCTYPE x [<!ENTITY a "aaaa">]>'
    bomb = rewrite_sheet_xml(base, lambda data: re.sub(rb"^(<\?xml[^>]*\?>)?", lambda m: (m.group(1) or b"") + doctype, data, count=1))

    r = post_import(client, bomb)

    assert r.status_code == 400
    assert db_rows("movimientos") == []


@pytest.mark.parametrize("limit,rows,fits", [(3, 3, True), (3, 4, False)])
def test_the_row_limit_is_exact(monkeypatch, limit, rows, fits):
    monkeypatch.setattr(xlsx, "MAX_XLSX_ROWS", limit)
    sheet = [HEADER, *[["2026-01-01", "Ana", "retiro", 1, -1]] * (rows - 1)]
    if fits:
        assert len(parse_workbook(xlsx_bytes({"movimientos": sheet}))["movimientos"]) == rows - 1
    else:
        with pytest.raises(InvalidWorkbook, match=f"{limit} filas"):
            parse_workbook(xlsx_bytes({"movimientos": sheet}))


@pytest.mark.parametrize("extra,fits", [(0, True), (1, False)])
def test_the_column_limit_is_exact(monkeypatch, extra, fits):
    monkeypatch.setattr(xlsx, "MAX_XLSX_COLUMNS", len(HEADER))
    header = [*HEADER, *["extra"] * extra]
    sheet = [header, ["2026-01-01", "Ana", "retiro", 1, -1, *[1] * extra]]
    if fits:
        parse_workbook(xlsx_bytes({"movimientos": sheet}))
    else:
        with pytest.raises(InvalidWorkbook, match=f"{len(HEADER)} columnas"):
            parse_workbook(xlsx_bytes({"movimientos": sheet}))


def test_the_uncompressed_limit_is_exact(monkeypatch):
    content = xlsx_bytes({"movimientos": [HEADER, ["2026-01-01", "Ana", "retiro", 1, -1]]})
    with zipfile.ZipFile(io.BytesIO(content)) as z:
        size = sum(info.file_size for info in z.infolist())

    monkeypatch.setattr(xlsx, "MAX_XLSX_UNCOMPRESSED_BYTES", size)
    parse_workbook(content)
    monkeypatch.setattr(xlsx, "MAX_XLSX_UNCOMPRESSED_BYTES", size - 1)
    with pytest.raises(InvalidWorkbook):
        parse_workbook(content)


def test_far_cells_are_rejected_fast_by_the_streaming_count():
    started = time.monotonic()
    with pytest.raises(InvalidWorkbook, match="30 columnas"):
        parse_workbook(sheet_with_far_cell("XFD1"))
    with pytest.raises(InvalidWorkbook, match="60.000 filas"):
        parse_workbook(sheet_with_far_cell("A1048576"))
    assert time.monotonic() - started < 2


@pytest.mark.parametrize("ref", ["A1:C1048576", "A1:XFD1"])
def test_a_huge_declared_dimension_with_few_rows_is_a_valid_workbook(ref):
    assert len(parse_workbook(with_dimension(ref, data_rows=50))["movimientos"]) == 50


def test_columns_beyond_the_limit_are_cut_off_when_the_file_declares_no_dimension():
    wide = xlsx_bytes({"movimientos": [["c"] * 31, ["x"] * 31]})
    content = rewrite_sheet_xml(wide, lambda data: re.sub(rb"<dimension[^>]*/>", b"", data))

    with pytest.raises(InvalidWorkbook, match="30 columnas"):
        parse_workbook(content)


def _truncate_sheet(content: bytes) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(content)) as src, zipfile.ZipFile(out, "w") as dst:
        for info in src.infolist():
            data = src.read(info.filename)
            dst.writestr(info.filename, data[: len(data) // 2] if info.filename == "xl/worksheets/sheet1.xml" else data)
    return out.getvalue()


def test_a_truncated_sheet_answers_400_and_keeps_the_data(client):
    from .helpers import insert_raw_movement

    insert_raw_movement(1)
    good = xlsx_bytes({"historial_fondo": [HIST_HEADER, ["2026-01-01", 100, 1, 100, 4000]] + [["2026-01-02", 100, 1, 100, 4000]] * 50})
    r = client.post("/api/import", headers=ADMIN, files={"file": ("x.xlsx", _truncate_sheet(good), XLSX)})

    assert r.status_code == 400 and r.json()["detail"] == "Archivo xlsx inválido"
    assert len(db_rows("movimientos")) == 1


def test_a_workbook_with_none_of_the_expected_sheets_is_refused_and_keeps_the_data(client):
    from .helpers import insert_raw_movement

    insert_raw_movement(1)
    r = client.post("/api/import", headers=ADMIN, files={"file": ("x.xlsx", xlsx_bytes({"Gastos": [["a", "b"], [1, 2]]}), XLSX)})

    assert r.status_code == 400
    assert "ninguna de las hojas esperadas (historial_fondo, movimientos, participantes_config)" in r.json()["detail"]
    assert len(db_rows("movimientos")) == 1


def test_openpyxl_parses_with_defusedxml_so_entity_bombs_are_refused():
    import openpyxl

    assert openpyxl.xml.DEFUSEDXML is True
