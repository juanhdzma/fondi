import datetime as dt
import math
import zipfile
from io import BytesIO

from openpyxl import Workbook, load_workbook

from . import messages, xlsx_messages
from .config import MAX_XLSX_COLUMNS, MAX_XLSX_ROWS, MAX_XLSX_UNCOMPRESSED_BYTES
from .dates import normalize_fecha, reject_future
from .db import TABLES
from .domain import ENUM_COLUMNS, DomainError, check_bound, check_enum, clean_name, validate_aporte_cop, validate_cuotas_sign

NAME_COLUMNS = {"persona", "nombre"}

# Without these columns (or their cells) the destructive import would load zeros; monto_cop is required per row on contributions.
# A negative balance or a withdrawal above the balance do get in: a restore loads the history as is.
REQUIRED_COLUMNS = {
    "historial_fondo": ["fecha", "valor_total", "precio_cuota", "cuotas_circ"],
    "movimientos": ["fecha", "persona", "tipo", "monto", "cuotas"],
    "participantes_config": ["fecha", "nombre", "accion"],
}

# Besides the table name, the import accepts the original Google Sheet names
# (e.g. "valor_total_usd", "valor_pesos") to migrate the real history.
COLUMN_ALIASES = {
    "historial_fondo": {
        "valor_total": ["valor_total_usd"],
        "precio_cuota": ["precio_cuota_usd"],
        "cuotas_circ": ["cuotas_en_circulacion"],
    },
    "movimientos": {
        "monto": ["monto_usd"],
        "monto_cop": ["valor_pesos"],
        "trm_dia": ["trm"],
    },
    "participantes_config": {},
}


def build_workbook(historial, movimientos, participantes_config):
    rows_by_sheet = {
        "historial_fondo": historial,
        "movimientos": movimientos,
        "participantes_config": participantes_config,
    }
    wb = Workbook()
    wb.remove(wb.active)
    for sheet_name, cols in TABLES.items():
        ws = wb.create_sheet(sheet_name)
        ws.append(cols)
        for r, row in enumerate(rows_by_sheet[sheet_name], start=2):
            for c, col in enumerate(cols, start=1):
                cell = ws.cell(row=r, column=c, value=row[col])
                if isinstance(cell.value, str):
                    # Without this, "=..." / "+..." / "@..." are stored as formulas and Excel runs them.
                    cell.data_type = "s"
    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


def _native_fecha(value):
    if isinstance(value, dt.datetime):
        if value.second:
            return value.strftime("%Y-%m-%dT%H:%M:%S")
        if value.hour or value.minute:
            return value.strftime("%Y-%m-%dT%H:%M")
        return value.strftime("%Y-%m-%d")
    if isinstance(value, dt.date):
        return value.strftime("%Y-%m-%d")
    return value


class InvalidWorkbook(DomainError):
    pass


def _to_enum(value, col):
    return check_enum(str(value).strip().lower() if value is not None else "", col)


# float() accepts "inf"/"nan": such a cell left reads answering 500 permanently.
def _to_float(value):
    if value is None:
        return 0.0
    if isinstance(value, str) and not value.strip():
        return 0.0
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise DomainError(xlsx_messages.no_es_numero(value)) from None
    if not math.isfinite(number):
        raise DomainError(xlsx_messages.no_es_numero_finito(value))
    return number


def _check_uncompressed_size(content: bytes):
    try:
        with zipfile.ZipFile(BytesIO(content)) as archive:
            total = sum(info.file_size for info in archive.infolist())
    except zipfile.BadZipFile as exc:
        raise InvalidWorkbook(xlsx_messages.xlsx_invalido()) from exc
    if total > MAX_XLSX_UNCOMPRESSED_BYTES:
        raise InvalidWorkbook(messages.exceeds_max_mb("El archivo descomprimido", MAX_XLSX_UNCOMPRESSED_BYTES))


def parse_workbook(content: bytes):
    _check_uncompressed_size(content)
    try:
        wb = load_workbook(BytesIO(content), data_only=True, read_only=True)
    except Exception as exc:
        raise InvalidWorkbook(xlsx_messages.xlsx_invalido()) from exc

    try:
        if not any(name in wb.sheetnames for name in TABLES):
            raise InvalidWorkbook(xlsx_messages.sin_hojas_conocidas(list(TABLES)))
        return {name: _parse_sheet(wb, name, cols) for name, cols in TABLES.items()}
    except DomainError:
        raise
    except Exception as exc:
        # read_only streams each sheet lazily: a truncated sheet XML only fails here, not in load_workbook.
        raise InvalidWorkbook(xlsx_messages.xlsx_invalido()) from exc
    finally:
        wb.close()


def _source_columns(sheet_name, header_set):
    aliases = COLUMN_ALIASES[sheet_name]
    return {
        col: next((a for a in [col, *aliases.get(col, [])] if a in header_set), None)
        for col in TABLES[sheet_name]
    }


# With read_only the declared dimensions are read without materializing anything; a cell at XFD1048576
# in normal mode reserved >3 GB. The streaming count covers a missing or lying <dimension>.
def _read_rows(ws, sheet_name):
    subject = xlsx_messages.hoja(sheet_name)
    if (ws.max_row or 0) > MAX_XLSX_ROWS:
        raise InvalidWorkbook(messages.exceeds_max(subject, "filas", MAX_XLSX_ROWS))
    if (ws.max_column or 0) > MAX_XLSX_COLUMNS:
        raise InvalidWorkbook(messages.exceeds_max(subject, "columnas", MAX_XLSX_COLUMNS))
    # iter_rows stops at the declared <dimension>: a smaller one would drop rows without any error.
    ws.reset_dimensions()
    rows = []
    for row in ws.iter_rows(values_only=True):
        if len(rows) >= MAX_XLSX_ROWS:
            raise InvalidWorkbook(messages.exceeds_max(subject, "filas", MAX_XLSX_ROWS))
        if len(row) > MAX_XLSX_COLUMNS:
            raise InvalidWorkbook(messages.exceeds_max(subject, "columnas", MAX_XLSX_COLUMNS))
        rows.append(row)
    return rows


def _parse_sheet(wb, sheet_name, cols):
    if sheet_name not in wb.sheetnames:
        return []
    rows = _read_rows(wb[sheet_name], sheet_name)
    if not rows:
        return []
    header = [str(h).strip().lower() if h is not None else "" for h in rows[0]]
    repeated = sorted({name for name in header if name and header.count(name) > 1})
    if repeated:
        raise InvalidWorkbook(xlsx_messages.columnas_repetidas(xlsx_messages.hoja(sheet_name), repeated))
    source = _source_columns(sheet_name, set(header))

    missing = [c for c in REQUIRED_COLUMNS[sheet_name] if source[c] is None]
    if missing:
        raise InvalidWorkbook(xlsx_messages.columnas_faltantes(sheet_name, missing))

    parsed = []
    required = REQUIRED_COLUMNS[sheet_name]
    for n, raw in enumerate(rows[1:], start=2):
        if _is_blank_row(raw):
            continue
        record = dict(zip(header, raw))
        item = {}
        for col in cols:
            value = record.get(source[col]) if source[col] else None
            if col in required and _is_blank(value):
                raise InvalidWorkbook(xlsx_messages.celda_vacia(sheet_name, n, col))
            try:
                item[col] = _parse_cell(value, col)
                check_bound(item[col], col)
            except DomainError as exc:
                raise InvalidWorkbook(xlsx_messages.celda_invalida(sheet_name, n, col, exc)) from None
        try:
            validate_aporte_cop(item.get("tipo"), item.get("monto_cop", 0))
            validate_cuotas_sign(item.get("tipo"), item.get("cuotas", 0))
        except DomainError as exc:
            raise InvalidWorkbook(xlsx_messages.fila_invalida(sheet_name, n, exc)) from None
        parsed.append(item)
    return parsed


def _is_blank(value):
    return value is None or (isinstance(value, str) and not value.strip())


def _is_blank_row(raw):
    return raw is None or all(_is_blank(v) for v in raw)


def _parse_cell(value, col):
    if col == "fecha":
        return reject_future(normalize_fecha(_native_fecha(value)))
    if col in ENUM_COLUMNS:
        return _to_enum(value, col)
    if col in NAME_COLUMNS:
        return clean_name(str(value))
    return _to_float(value)
