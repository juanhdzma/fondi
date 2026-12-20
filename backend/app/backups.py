import datetime as dt
import glob
import os
import sqlite3
import time

BACKUPS_TO_KEEP = 5
AUTO = "auto"
PREIMPORT = "preimport"
STAMP_FORMAT = "%Y%m%dT%H%M%S%fZ"


def _pattern(path: str, kind: str) -> str:
    return f"{path}.*.{kind}.bak"


# Los .bak anteriores a la separación (sin tipo) cuentan como pre-import: son los que protegen un restore.
def _backups_of(path: str, kind: str) -> list[str]:
    typed = set(glob.glob(_pattern(path, kind)))
    if kind == AUTO:
        return sorted(typed)
    legacy = set(glob.glob(f"{path}.*.bak")) - set(glob.glob(_pattern(path, AUTO)))
    return sorted(typed | legacy)


def remove_orphan_tmp(path: str) -> None:
    for orphan in glob.glob(f"{path}.*.bak.tmp"):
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

    for old in _backups_of(path, kind)[:-BACKUPS_TO_KEEP]:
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
