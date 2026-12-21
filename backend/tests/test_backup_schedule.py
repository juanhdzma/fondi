import asyncio
import datetime as dt
import os

import pytest
from fastapi.testclient import TestClient

from app import main
from app.backups import AUTO, PREIMPORT, backup_db, seconds_until_next_auto_backup
from app.main import _periodic_backup

from .helpers import backup_names


T0 = dt.datetime(2026, 1, 1, 12, 0, 0, tzinfo=dt.timezone.utc)


def test_waits_only_the_remaining_time_since_the_last_auto_backup(db, tmp_path):
    assert seconds_until_next_auto_backup(db, 3600) == 0.0
    target = backup_db(db, AUTO, now=T0)
    mtime = os.path.getmtime(target)
    assert seconds_until_next_auto_backup(db, 3600, now_ts=mtime + 600) == pytest.approx(3000)
    assert seconds_until_next_auto_backup(db, 3600, now_ts=mtime + 7200) == 0.0


def test_recent_preimport_does_not_postpone_the_auto_backup(db):
    backup_db(db, PREIMPORT, now=T0)
    assert seconds_until_next_auto_backup(db, 3600) == 0.0


class StopLoop(Exception):
    pass


def run_loop(interval_h, grace_s, max_sleeps):
    delays = []

    async def recording_sleep(delay):
        delays.append(delay)
        if len(delays) == max_sleeps:
            raise StopLoop

    with pytest.raises(StopLoop):
        asyncio.run(_periodic_backup(interval_h, grace_s=grace_s, sleep=recording_sleep))
    return delays


def test_loop_writes_nothing_before_the_first_wait_ends(db, tmp_path):
    assert run_loop(24, grace_s=60, max_sleeps=1) == [60]
    assert not list(tmp_path.glob("*.bak"))


def test_loop_snapshots_after_each_wait_and_then_sleeps_the_full_interval(db, tmp_path):
    delays = run_loop(2, grace_s=60, max_sleeps=4)

    assert delays == [60, 7200, 7200, 7200]
    assert len(backup_names(tmp_path, AUTO)) == 3


def test_a_failed_snapshot_is_retried_within_the_hour_and_the_normal_interval_resumes_after_a_success(db, monkeypatch):
    outcomes = iter([OSError("disco lleno"), "ok.bak", "ok.bak"])

    def flaky(*_args, **_kwargs):
        outcome = next(outcomes)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    monkeypatch.setattr(main, "backup_db", flaky)

    assert run_loop(24, grace_s=60, max_sleeps=4) == [60, 3600, 86400, 86400]


def test_the_retry_after_a_failure_never_waits_longer_than_the_interval(db, monkeypatch):
    monkeypatch.setattr(main, "backup_db", lambda *_a, **_k: (_ for _ in ()).throw(OSError("x")))

    assert run_loop(0.5, grace_s=60, max_sleeps=3) == [60, 1800, 1800]


def test_loop_first_wait_is_the_time_remaining_when_it_exceeds_the_grace(db, monkeypatch):
    monkeypatch.setattr("app.main.seconds_until_next_auto_backup", lambda path, interval_s: 500)

    assert run_loop(1, grace_s=60, max_sleeps=2) == [500, 3600]


def test_loop_first_wait_is_never_shorter_than_the_grace(db, monkeypatch):
    monkeypatch.setattr("app.main.seconds_until_next_auto_backup", lambda path, interval_s: 10)

    assert run_loop(1, grace_s=60, max_sleeps=1) == [60]


def test_loop_keeps_running_when_a_backup_fails(db, tmp_path, monkeypatch):
    calls = []

    def failing_backup(path, kind):
        calls.append(kind)
        raise OSError("disco lleno")

    monkeypatch.setattr("app.main.backup_db", failing_backup)

    assert run_loop(1, grace_s=1, max_sleeps=3) == [1, 3600, 3600]
    assert calls == [AUTO, AUTO]


def test_the_wait_counts_from_the_newest_auto_backup(db, tmp_path):
    old = backup_db(db, AUTO, now=T0)
    new = backup_db(db, AUTO, now=T0 + dt.timedelta(seconds=1))
    os.utime(old, (1000, 1000))
    os.utime(new, (5000, 5000))

    assert seconds_until_next_auto_backup(db, 3600, now_ts=5600) == 3000
    assert seconds_until_next_auto_backup(db, 3600, now_ts=1600) == 7000


@pytest.mark.parametrize("hours,scheduled", [("0", False), ("1", True)])
def test_the_periodic_backup_only_starts_with_a_positive_interval(tmp_path, monkeypatch, hours, scheduled):


    calls = []

    async def spy(interval_h):
        calls.append(interval_h)

    monkeypatch.setattr(main, "_periodic_backup", spy)
    monkeypatch.setenv("DB_PATH", str(tmp_path / "s.db"))
    monkeypatch.setenv("BACKUP_INTERVAL_H", hours)

    with TestClient(main.create_app()):
        pass

    assert bool(calls) is scheduled
