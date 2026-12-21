import datetime as dt
import glob
import os
import sqlite3
import time

AUTO = "auto"
PREIMPORT = "preimport"
# Automatic copies are cheap (KB-MB) and a bad write may go unnoticed for days; pre-import ones guard a restore.
BACKUPS_TO_KEEP = {AUTO: 14, PREIMPORT: 5}
STAMP_FORMAT = "%Y%m%dT%H%M%S%fZ"


def _pattern(path: str, suffix: str) -> str:
    return f"{glob.escape(path)}.*.{suffix}"


# Untyped .bak files predate the split and count as pre-import: they are the ones protecting a restore.
def _backups_of(path: str, kind: str) -> list[str]:
    typed = set(glob.glob(_pattern(path, f"{kind}.bak")))
    if kind == AUTO:
        return sorted(typed)
    legacy = set(glob.glob(_pattern(path, "bak"))) - set(glob.glob(_pattern(path, f"{AUTO}.bak")))
    return sorted(typed | legacy)


def remove_orphan_tmp(path: str) -> None:
    for orphan in glob.glob(_pattern(path, "bak.tmp")):
        try:
            os.remove(orphan)
        except OSError:
            pass


def _free_target(path: str, kind: str, now: dt.datetime) -> str:
    while True:
        target = f"{path}.{now.strftime(STAMP_FORMAT)}.{kind}.bak"
        if not os.path.exists(target):
            return target
        now += dt.timedelta(microseconds=1)


def _quick_check(connection) -> str:
    return connection.execute("PRAGMA quick_check").fetchone()[0]


def backup_db(path: str, kind: str = PREIMPORT, now: dt.datetime | None = None) -> str | None:
    if not os.path.isfile(path):
        return None

    now = now or dt.datetime.now(dt.timezone.utc)
    target = _free_target(path, kind, now)
    partial = target + ".tmp"
    source = sqlite3.connect(path, timeout=10)
    try:
        destination = sqlite3.connect(partial)
        try:
            source.backup(destination)
            if kind == AUTO and _quick_check(destination) != "ok":
                raise sqlite3.DatabaseError("quick_check falló en el backup")
        finally:
            destination.close()
        os.chmod(partial, 0o600)
        os.replace(partial, target)
    except BaseException:
        if os.path.exists(partial):
            os.remove(partial)
        raise
    finally:
        source.close()

    for old in _backups_of(path, kind)[:-BACKUPS_TO_KEEP[kind]]:
        try:
            os.remove(old)
        except OSError:
            pass
    return target


def seconds_until_next_auto_backup(path: str, interval_s: float, now_ts: float | None = None) -> float:
    existing = _backups_of(path, AUTO)
    if not existing:
        return 0.0
    now_ts = time.time() if now_ts is None else now_ts
    newest = max(os.path.getmtime(f) for f in existing)
    return max(0.0, newest + interval_s - now_ts)
