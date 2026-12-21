import sqlite3
from contextlib import contextmanager

import pytest

from app import db as db_module
from app.db import get_conn, insert_row, last_snapshot, last_trm, replace_all

from .helpers import ADMIN, HIST_HEADER, MOV_HEADER, PART_HEADER, db_all, import_sheets


def history_row(fecha, trm):
    return {"fecha": fecha, "valor_total": 1, "precio_cuota": 1, "cuotas_circ": 1, "trm": trm}


def insert_history(*rows):
    with get_conn() as conn:
        for row in rows:
            insert_row(conn, "historial_fondo", row)


def latest_trm():
    with get_conn() as conn:
        return last_trm(conn)


def test_last_trm_is_none_without_history(db):
    assert latest_trm() is None


def test_last_trm_takes_the_most_recent_date_and_skips_zero_rates(db):
    insert_history(history_row("2026-02-01", 4100), history_row("2026-01-01", 3000), history_row("2026-03-01", 0))

    assert latest_trm() == 4100


def test_last_trm_breaks_a_date_tie_with_the_latest_row(db):
    insert_history(history_row("2026-01-01", 3000), history_row("2026-02-01", 4100), history_row("2026-02-01", 4200))

    assert latest_trm() == 4200


def test_last_trm_is_none_when_every_rate_is_zero(db):
    insert_history(history_row("2026-01-01", 0))

    assert latest_trm() is None


def test_a_zero_rate_in_the_history_is_not_used_for_a_new_valuation(client):
    insert_history(history_row("2026-01-01", 0))

    r = client.post("/api/fondo", headers=ADMIN, json={"fecha": "2026-02-01", "valor_total": 100})

    assert r.status_code == 400
    assert r.json()["detail"] == "No hay una TRM disponible; ingresa una"


def seed_participant(nombre):
    with get_conn() as conn:
        conn.execute("INSERT INTO participantes_config (fecha, nombre, accion) VALUES ('2026-01-01', ?, 'agregar')", (nombre,))


def test_replace_all_holds_the_write_lock_while_it_backs_up(db, monkeypatch):
    seed_participant("Viejo")
    lock_attempts = []

    def backup_that_probes_the_lock(path, kind):
        other = sqlite3.connect(path, timeout=0)
        try:
            other.execute("BEGIN IMMEDIATE")
            lock_attempts.append("free")
        except sqlite3.OperationalError as exc:
            lock_attempts.append(str(exc))
        finally:
            other.close()

    monkeypatch.setattr(db_module, "backup_db", backup_that_probes_the_lock)

    replace_all([], [], [{"fecha": "2026-02-01", "nombre": "Nuevo", "accion": "agregar"}])

    assert lock_attempts == ["database is locked"]


def test_replace_all_backs_up_before_it_deletes(db, monkeypatch):
    seed_participant("Viejo")
    seen_by_the_backup = []

    def spying_backup(path, kind):
        with sqlite3.connect(path) as conn:
            seen_by_the_backup.extend(r[0] for r in conn.execute("SELECT nombre FROM participantes_config"))

    monkeypatch.setattr(db_module, "backup_db", spying_backup)

    replace_all([], [], [{"fecha": "2026-02-01", "nombre": "Nuevo", "accion": "agregar"}])

    assert seen_by_the_backup == ["Viejo"]


def test_a_failed_backup_leaves_the_data_untouched(db, monkeypatch):
    seed_participant("Viejo")

    def failing_backup(path, kind):
        raise OSError("disco lleno")

    monkeypatch.setattr(db_module, "backup_db", failing_backup)

    with pytest.raises(OSError):
        replace_all([], [], [{"fecha": "2026-02-01", "nombre": "Nuevo", "accion": "agregar"}])

    with get_conn() as conn:
        assert [r[0] for r in conn.execute("SELECT nombre FROM participantes_config")] == ["Viejo"]


def test_fetch_all_reads_one_consistent_snapshot(db, monkeypatch):
    original = db_module._select

    def select_then_let_another_request_write(conn, table, *args, **kwargs):
        rows = original(conn, table, *args, **kwargs).fetchall()
        if table == "historial_fondo":
            with get_conn() as other:
                insert_row(other, "movimientos", {
                    "fecha": "2026-01-01", "persona": "Ana", "tipo": "aporte", "monto": 1, "precio_cuota_dia": 1,
                    "cuotas": 1, "monto_cop": 4000, "trm_dia": 4000,
                })
        return rows

    monkeypatch.setattr(db_module, "_select", select_then_let_another_request_write)

    assert db_module.fetch_all()["movimientos"] == []


def test_init_db_enables_wal_and_writes_the_probe(db):
    with get_conn() as conn:
        assert conn.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
        assert conn.execute("PRAGMA user_version").fetchone()[0] == 1


def test_init_db_fails_when_the_write_probe_cannot_write(db, monkeypatch):
    real = db_module.get_conn

    class Proxy:
        def __init__(self, conn):
            self.conn = conn

        def execute(self, sql, *args):
            if "user_version" in sql:
                raise sqlite3.OperationalError("attempt to write a readonly database")
            return self.conn.execute(sql, *args)

        def executescript(self, sql):
            return self.conn.executescript(sql)


    @contextmanager
    def failing_probe():
        with real() as conn:
            yield Proxy(conn)

    monkeypatch.setattr(db_module, "get_conn", failing_probe)
    with pytest.raises(sqlite3.OperationalError):
        db_module.init_db()


def test_get_all_orders_each_table_by_date_then_insertion_id_and_keeps_one_valuation_per_day(client):
    r = import_sheets(client, {
        "historial_fondo": [
            HIST_HEADER,
            ["2026-03-01", 300, 1, 300, 4000],
            ["2026-02-01", 200, 1, 200, 4000],
            ["2026-01-01", 100, 1, 100, 4000],
            ["2026-02-01", 210, 1, 210, 4000],
        ],
        "movimientos": [
            MOV_HEADER,
            ["2026-03-01", "Cata", "aporte", 1, 1, 1, 4000, 4000],
            ["2026-01-05", "Beto", "aporte", 1, 1, 1, 4000, 4000],
            ["2026-01-05", "Ana", "aporte", 1, 1, 1, 4000, 4000],
            ["2026-01-01", "Dani", "aporte", 1, 1, 1, 4000, 4000],
        ],
        "participantes_config": [
            PART_HEADER,
            ["2026-06-01", "Ana", "agregar"],
            ["2026-03-01", "Ana", "quitar"],
            ["2026-03-01", "Ana", "ocultar"],
            ["2026-01-01", "Ana", "agregar"],
        ],
    })
    assert r.status_code == 200

    data = db_all()
    assert [h["valor_total"] for h in data["historial"]] == [100, 210, 300]
    assert [m["persona"] for m in data["movimientos"]] == ["Dani", "Beto", "Ana", "Cata"]
    assert [(p["fecha"], p["accion"]) for p in data["participantes_config"]] == [
        ("2026-01-01", "agregar"), ("2026-03-01", "quitar"), ("2026-03-01", "ocultar"), ("2026-06-01", "agregar"),
    ]


def test_the_person_index_serves_the_balance_lookup(db):
    with get_conn() as conn:
        plan = " ".join(row[3] for row in conn.execute(
            "EXPLAIN QUERY PLAN SELECT COALESCE(SUM(cuotas), 0) FROM movimientos WHERE persona = ?", ("Ana",),
        ))

    assert "idx_movimientos_persona" in plan


def test_the_latest_valuation_and_rate_of_a_tied_date_are_the_last_inserted_row(db):
    with get_conn() as conn:
        insert_row(conn, "historial_fondo", {"fecha": "2026-01-05T10:00", "valor_total": 100, "precio_cuota": 1, "cuotas_circ": 100, "trm": 4000})
        insert_row(conn, "historial_fondo", {"fecha": "2026-01-05T10:00", "valor_total": 200, "precio_cuota": 2, "cuotas_circ": 100, "trm": 4100})
    with get_conn() as conn:
        assert last_snapshot(conn)["valor_total"] == 200
        assert last_trm(conn) == 4100
