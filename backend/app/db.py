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
        # Prueba de escritura: sin ella un volumen read-only deja el container "healthy" y solo fallan los saves.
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


def insert_historial(conn, row):
    _insert_rows(conn, "historial_fondo", [row])


def insert_movimiento(conn, row):
    _insert_rows(conn, "movimientos", [row])


def insert_participante(conn, row):
    _insert_rows(conn, "participantes_config", [row])


# ORDER BY explícito: sin él el orden es el de inserción (el del xlsx tras un import) y el
# front resuelve "última acción/valuación" por posición.
def fetch_all():
    with get_conn() as conn:
        return {
            table: [
                dict(r) for r in conn.execute(
                    f"SELECT {', '.join(columns)} FROM {table} ORDER BY fecha, id"
                )
            ]
            for table, columns in TABLES.items()
        }


def participant_log(conn):
    return [dict(r) for r in conn.execute("SELECT fecha, nombre, accion FROM participantes_config ORDER BY fecha, id")]


def movement_names(conn):
    return [r["persona"] for r in conn.execute("SELECT DISTINCT persona FROM movimientos")]


def sum_cuotas(conn, persona=None):
    row = conn.execute(
        "SELECT COALESCE(SUM(cuotas), 0) AS total, "
        "COALESCE(SUM(CASE WHEN persona = ? THEN cuotas END), 0) AS persona FROM movimientos",
        (persona,),
    ).fetchone()
    return row["total"], row["persona"]


# BEGIN IMMEDIATE antes de leer las cuotas: sin él dos retiros concurrentes leen el mismo saldo
# y ambos pasan la validación (el log es append-only, no hay cómo deshacerlo).
def begin_write(conn):
    conn.execute("BEGIN IMMEDIATE")


def last_trm(conn):
    row = conn.execute("SELECT trm FROM historial_fondo WHERE trm > 0 ORDER BY fecha DESC, id DESC LIMIT 1").fetchone()
    return row["trm"] if row else None


def last_snapshot(conn):
    row = conn.execute(
        "SELECT fecha, valor_total, precio_cuota, cuotas_circ, trm FROM historial_fondo ORDER BY fecha DESC, id DESC LIMIT 1"
    ).fetchone()
    return dict(row) if row else None


def has_historial(conn):
    return conn.execute("SELECT 1 FROM historial_fondo LIMIT 1").fetchone() is not None


# El backup va dentro del lock de escritura: si no, un movimiento entre el backup y el DELETE se pierde sin quedar en el respaldo.
def replace_all(historial, movimientos, participantes_config):
    with get_conn() as conn:
        begin_write(conn)
        backup_db(db_path(), PREIMPORT)
        for table in TABLES:
            conn.execute(f"DELETE FROM {table}")
        _insert_rows(conn, "historial_fondo", historial)
        _insert_rows(conn, "movimientos", movimientos)
        _insert_rows(conn, "participantes_config", participantes_config)
