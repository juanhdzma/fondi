import datetime as dt
import os
import sqlite3
import stat

import pytest

from app import backups
from app.backups import AUTO, BACKUPS_TO_KEEP, PREIMPORT, backup_db, seconds_until_next_auto_backup
from app.db import get_conn, init_db, insert_row

from .helpers import ADMIN, XLSX, backup_names, xlsx_bytes


T0 = dt.datetime(2026, 1, 1, 12, 0, 0, tzinfo=dt.timezone.utc)


def test_each_kind_of_backup_rotates_separately(db, tmp_path):
    for i in range(BACKUPS_TO_KEEP[PREIMPORT] + 2):
        backup_db(db, PREIMPORT, now=T0 + dt.timedelta(seconds=i))
    for i in range(BACKUPS_TO_KEEP[AUTO] + 2):
        backup_db(db, AUTO, now=T0 + dt.timedelta(seconds=100 + i))

    pre, auto = backup_names(tmp_path, PREIMPORT), backup_names(tmp_path, AUTO)
    assert len(pre) == BACKUPS_TO_KEEP[PREIMPORT] and len(auto) == BACKUPS_TO_KEEP[AUTO]
    assert pre[-1].split(".")[2] == "20260101T120006000000Z"
    assert auto[-1].split(".")[2] == "20260101T120155000000Z"


def test_auto_backup_never_pushes_out_a_preimport(db, tmp_path):
    backup_db(db, PREIMPORT, now=T0)
    for i in range(10):
        backup_db(db, AUTO, now=T0 + dt.timedelta(hours=i + 1))
    assert len(backup_names(tmp_path, PREIMPORT)) == 1


def test_legacy_untyped_bak_counts_as_preimport(db, tmp_path):
    legacy = tmp_path / "t.db.20250101T000000.bak"
    legacy.write_bytes(b"x")
    for i in range(5):
        backup_db(db, PREIMPORT, now=T0 + dt.timedelta(seconds=i))
    assert not legacy.exists()
    for i in range(5):
        backup_db(db, AUTO, now=T0 + dt.timedelta(seconds=i))
    assert len(backup_names(tmp_path, PREIMPORT)) == 5


def test_legacy_bak_is_not_deleted_by_an_auto_backup(db, tmp_path):
    legacy = tmp_path / "t.db.20250101T000000.bak"
    legacy.write_bytes(b"x")
    for i in range(8):
        backup_db(db, AUTO, now=T0 + dt.timedelta(seconds=i))
    assert legacy.exists()


def test_two_backups_in_the_same_second_do_not_overwrite_each_other(db, tmp_path):
    first = backup_db(db, AUTO, now=T0)
    second = backup_db(db, AUTO, now=T0)
    assert first != second
    assert len(backup_names(tmp_path, AUTO)) == 2


def test_mid_failure_leaves_no_partial_bak_or_tmp(db, tmp_path, monkeypatch):
    def fail(*args):
        raise OSError("falla")

    monkeypatch.setattr(backups.os, "replace", fail)
    with pytest.raises(OSError):
        backup_db(db, AUTO, now=T0)

    assert not list(tmp_path.glob("*.bak")) and not list(tmp_path.glob("*.tmp"))


def test_init_db_removes_orphan_tmp_files(db, tmp_path):
    orphan = tmp_path / "t.db.20260101T000000000000Z.auto.bak.tmp"
    orphan.write_bytes(b"x")
    init_db()
    assert not orphan.exists()


def test_backup_and_db_are_mode_0600(db, tmp_path):
    target = backup_db(db, AUTO, now=T0)
    assert stat.S_IMODE(os.stat(target).st_mode) == 0o600
    assert stat.S_IMODE(os.stat(db).st_mode) == 0o600


@pytest.mark.skipif(os.geteuid() == 0, reason="root ignora los permisos")
def test_init_db_fails_on_a_read_only_directory(tmp_path, monkeypatch):
    folder = tmp_path / "ro"
    folder.mkdir()
    monkeypatch.setenv("DB_PATH", str(folder / "t.db"))
    init_db()
    os.chmod(folder / "t.db", 0o400)
    for leftover in folder.glob("t.db-*"):
        leftover.unlink()
    os.chmod(folder, 0o500)
    try:
        with pytest.raises(sqlite3.OperationalError):
            init_db()
    finally:
        os.chmod(folder, 0o700)


def test_backup_of_a_missing_database_returns_none_and_creates_nothing(tmp_path):
    path = tmp_path / "missing.db"

    assert backup_db(str(path), AUTO) is None
    assert list(tmp_path.iterdir()) == []


def test_import_backs_up_the_db(client, tmp_path):
    client.post("/api/participante", headers=ADMIN,
                json={"fecha": "2026-01-01T00:00", "nombre": "Viejo", "accion": "agregar"})

    content = xlsx_bytes({"participantes_config": [
        ["fecha", "nombre", "accion"],
        ["2026-01-10", "Nuevo", "agregar"],
    ]})
    r = client.post("/api/import", headers=ADMIN,
                    files={"file": ("data.xlsx", content, XLSX)})
    assert r.status_code == 200

    backups = list(tmp_path.glob("test.db.*.bak"))
    assert len(backups) == 1

    viejo = sqlite3.connect(backups[0])
    nombres = [row[0] for row in viejo.execute("SELECT nombre FROM participantes_config")]
    viejo.close()
    assert nombres == ["Viejo"]


def test_a_backup_can_be_opened_and_has_the_rows_it_was_taken_with(db, tmp_path):

    with get_conn() as conn:
        insert_row(conn, "participantes_config", {"fecha": "2026-01-01", "nombre": "Ana", "accion": "agregar"})
        insert_row(conn, "historial_fondo", {"fecha": "2026-01-01", "valor_total": 100, "precio_cuota": 1, "cuotas_circ": 100, "trm": 4000})
    target = backup_db(db, AUTO, now=T0)
    with get_conn() as conn:
        insert_row(conn, "participantes_config", {"fecha": "2026-01-02", "nombre": "Beto", "accion": "agregar"})

    restored = sqlite3.connect(target)
    try:
        assert [row[0] for row in restored.execute("SELECT nombre FROM participantes_config")] == ["Ana"]
        assert restored.execute("SELECT valor_total FROM historial_fondo").fetchone() == (100,)
    finally:
        restored.close()


def test_a_preimport_backup_never_rotates_out_the_automatic_ones(db, tmp_path):
    for i in range(5):
        backup_db(db, AUTO, now=T0 + dt.timedelta(seconds=i))
    for i in range(7):
        backup_db(db, PREIMPORT, now=T0 + dt.timedelta(seconds=100 + i))

    assert len(backup_names(tmp_path, AUTO)) == 5
    assert len(backup_names(tmp_path, PREIMPORT)) == BACKUPS_TO_KEEP[PREIMPORT]


def test_a_legacy_bak_present_does_not_make_a_preimport_rotation_eat_automatic_backups(db, tmp_path):
    (tmp_path / "t.db.20250101T000000.bak").write_bytes(b"x")
    for i in range(5):
        backup_db(db, AUTO, now=T0 + dt.timedelta(seconds=i))
    for i in range(3):
        backup_db(db, PREIMPORT, now=T0 + dt.timedelta(seconds=100 + i))

    assert len(backup_names(tmp_path, AUTO)) == 5


def test_an_automatic_backup_of_a_corrupt_copy_is_discarded_and_keeps_the_previous_ones(db, tmp_path, monkeypatch):
    backup_db(db, AUTO, now=T0)
    monkeypatch.setattr(backups, "_quick_check", lambda connection: "*** in database main ***")

    with pytest.raises(sqlite3.DatabaseError, match="quick_check"):
        backup_db(db, AUTO, now=T0 + dt.timedelta(hours=1))

    assert len(backup_names(tmp_path, AUTO)) == 1
    assert not list(tmp_path.glob("*.tmp"))


def test_a_preimport_backup_is_never_blocked_by_the_integrity_check(db, tmp_path, monkeypatch):
    monkeypatch.setattr(backups, "_quick_check", lambda connection: "*** in database main ***")

    backup_db(db, PREIMPORT, now=T0)

    assert len(backup_names(tmp_path, PREIMPORT)) == 1


def test_a_path_with_glob_characters_still_rotates_and_waits(tmp_path, monkeypatch):
    folder = tmp_path / "a[1]"
    folder.mkdir()
    monkeypatch.setenv("DB_PATH", str(folder / "f*.db"))
    init_db()
    path = str(folder / "f*.db")

    for i in range(BACKUPS_TO_KEEP[AUTO] + 3):
        backup_db(path, AUTO, now=T0 + dt.timedelta(seconds=i))

    assert len(list(folder.glob("f[*].db.*.auto.bak"))) == BACKUPS_TO_KEEP[AUTO]
    assert seconds_until_next_auto_backup(path, 3600) > 0


def test_the_import_logs_which_preimport_backup_it_took(client, tmp_path, caplog):
    caplog.set_level("WARNING", logger="fondi")
    content = xlsx_bytes({"participantes_config": [["fecha", "nombre", "accion"], ["2026-01-10", "Nuevo", "agregar"]]})

    r = client.post("/api/import", headers=ADMIN, files={"file": ("data.xlsx", content, XLSX)})

    assert r.status_code == 200
    (backup,) = tmp_path.glob("test.db.*.preimport.bak")
    assert f"backup={str(backup)!r}" in caplog.text
