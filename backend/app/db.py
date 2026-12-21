import os
import sqlite3
from contextlib import contextmanager

from .backups import PREIMPORT, backup_db, remove_orphan_tmp

TABLES = {
    "historial_fondo": ("fecha", "valor_total", "precio_cuota", "cuotas_circ", "trm"),
    "movimientos": ("fecha", "persona", "tipo", "monto", "precio_cuota_dia", "cuotas", "monto_cop", "trm_dia"),
    "participantes_config": ("fecha", "nombre", "accion"),
}


def db_path() -> str:
    return os.environ.get("DB_PATH", "/data/fondi.db")


LATEST_FIRST = "fecha DESC, id DESC"

SCHEMA = """
CREATE TABLE IF NOT EXISTS historial_fondo (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fecha TEXT NOT NULL,
    valor_total REAL NOT NULL,
    precio_cuota REAL NOT NULL,
    cuotas_circ REAL NOT NULL,
    trm REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS movimientos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fecha TEXT NOT NULL,
    persona TEXT NOT NULL,
    tipo TEXT NOT NULL,
    monto REAL NOT NULL,
    precio_cuota_dia REAL NOT NULL,
    cuotas REAL NOT NULL,
    monto_cop REAL NOT NULL,
    trm_dia REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS participantes_config (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fecha TEXT NOT NULL,
    nombre TEXT NOT NULL,
    accion TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_historial_fondo_fecha ON historial_fondo (fecha, id);
CREATE INDEX IF NOT EXISTS idx_movimientos_fecha ON movimientos (fecha, id);
CREATE INDEX IF NOT EXISTS idx_movimientos_persona ON movimientos (persona);
CREATE INDEX IF NOT EXISTS idx_participantes_config_fecha ON participantes_config (fecha, id);
"""


@contextmanager
def get_conn():
    conn = sqlite3.connect(db_path(), timeout=10)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db():
    with get_conn() as conn:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.executescript(SCHEMA)
        # Write probe: without it a read-only volume leaves the container "healthy" and only the saves fail.
        conn.execute("PRAGMA user_version = 1")
    remove_orphan_tmp(db_path())
    _restrict_permissions(db_path())


def _restrict_permissions(path):
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass


def _insert_rows(conn, table, rows):
    columns = TABLES[table]
    conn.executemany(
        f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({', '.join(':' + c for c in columns)})",
        rows,
    )


def insert_row(conn, table, row):
    _insert_rows(conn, table, [row])


# Explicit ORDER BY: without it rows come back in insertion order (the xlsx order after an import) and
# "latest action/valuation" is resolved by position.
def _select(conn, table, order="fecha, id", limit=""):
    return conn.execute(f"SELECT id, {', '.join(TABLES[table])} FROM {table} ORDER BY {order} {limit}")


# Without BEGIN each SELECT sees the latest commit: a POST between two reads would mix states.
@contextmanager
def read_conn():
    with get_conn() as conn:
        conn.execute("BEGIN")
        yield conn


def fetch_all():
    with read_conn() as conn:
        return {table: [dict(r) for r in _select(conn, table)] for table in TABLES}


def participant_log(conn):
    return [dict(r) for r in _select(conn, "participantes_config")]


def movement_names(conn):
    return [r["persona"] for r in conn.execute("SELECT DISTINCT persona FROM movimientos")]


def last_movement_dates(conn):
    return {r["persona"]: r["last"] for r in conn.execute("SELECT persona, MAX(fecha) AS last FROM movimientos GROUP BY persona")}


def last_any_movement_date(conn):
    return conn.execute("SELECT MAX(fecha) FROM movimientos").fetchone()[0]


def total_cuotas(conn):
    return conn.execute("SELECT COALESCE(SUM(cuotas), 0) FROM movimientos").fetchone()[0]


def person_cuotas(conn, persona):
    return conn.execute("SELECT COALESCE(SUM(cuotas), 0) FROM movimientos WHERE persona = ?", (persona,)).fetchone()[0]


# BEGIN IMMEDIATE before reading shares: without it two concurrent withdrawals read the same balance
# and both pass validation (the log is append-only, there is no undo).
def begin_write(conn):
    conn.execute("BEGIN IMMEDIATE")


def last_trm(conn):
    row = conn.execute(f"SELECT trm FROM historial_fondo WHERE trm > 0 ORDER BY {LATEST_FIRST} LIMIT 1").fetchone()
    return row["trm"] if row else None


def last_snapshot(conn):
    row = _select(conn, "historial_fondo", LATEST_FIRST, "LIMIT 1").fetchone()
    return dict(row) if row else None


# The backup runs inside the write lock: otherwise a movement between the backup and the DELETE is lost without being in the backup.
def replace_all(historial, movimientos, participantes_config):
    with get_conn() as conn:
        begin_write(conn)
        backup = backup_db(db_path(), PREIMPORT)
        for table in TABLES:
            conn.execute(f"DELETE FROM {table}")
        conn.execute("DELETE FROM sqlite_sequence")
        _insert_rows(conn, "historial_fondo", historial)
        _insert_rows(conn, "movimientos", movimientos)
        _insert_rows(conn, "participantes_config", participantes_config)
    return backup
