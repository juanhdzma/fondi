import sqlite3

import pytest

from app import db as db_module
from app.db import get_conn, insert_row, last_trm, replace_all

from .helpers import ADMIN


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
