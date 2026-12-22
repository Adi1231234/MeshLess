"""The copy holds what a PC needs to connect again and nothing else of the hub's database, which is
gone from the disk afterwards however the backup ends."""

import contextlib
import json
import sqlite3
import sys

import backup
import pytest

KEY = "A" * 43


def fake_export(rows: list[tuple]):
    """In place of Cloudflare's export: a database as the hub's, with `rows` of devices."""
    def export(target, _timestamp):
        with contextlib.closing(sqlite3.connect(target)) as db, db:
            db.execute("CREATE TABLE devices (id, name, public_key, state, state_at, last_seen)")
            db.execute("CREATE TABLE events (actor TEXT)")
            db.execute("INSERT INTO events VALUES ('person@example.com')")
            db.executemany("INSERT INTO devices VALUES (?, ?, ?, ?, ?, 'not copied')", rows)
    return export


@pytest.fixture
def folder(monkeypatch, tmp_path):
    monkeypatch.setattr(backup, "FOLDER", tmp_path)
    monkeypatch.setattr(sys, "argv", ["backup.py"])
    return tmp_path


def test_saves_the_devices_alone_and_deletes_the_database(folder, monkeypatch, capsys):
    rows = [("pc-1", "קופה 1", KEY, None, None), ("pc-2", "Till 2", None, "uninstalled", 7)]
    monkeypatch.setattr(backup, "export", fake_export(rows))
    backup.main()
    [saved] = folder.iterdir()
    copy = json.loads(saved.read_text(encoding="utf-8"))
    assert copy["devices"] == [
        {"id": "pc-1", "name": "קופה 1", "public_key": KEY, "state": None, "state_at": None},
        {"id": "pc-2", "name": "Till 2", "public_key": None, "state": "uninstalled", "state_at": 7}]
    printed = capsys.readouterr().out
    assert "2 devices" in printed
    assert KEY not in printed


def test_an_empty_hub_saves_nothing_and_keeps_the_older_copy(folder, monkeypatch):
    older = folder / "hub-devices-2026-01-01T000000Z.json"
    older.write_text("{}", encoding="utf-8")
    monkeypatch.setattr(backup, "export", fake_export([]))
    with pytest.raises(SystemExit, match="no devices"):
        backup.main()
    assert list(folder.iterdir()) == [older]


def test_a_failed_export_leaves_nothing_behind(folder, monkeypatch):
    def fail(target, _timestamp):
        target.write_bytes(b"half")
        raise SystemExit("failed")

    monkeypatch.setattr(backup, "export", fail)
    with pytest.raises(SystemExit):
        backup.main()
    assert list(folder.iterdir()) == []


def test_a_copy_of_an_earlier_time_is_named_by_it(folder, monkeypatch):
    monkeypatch.setattr(sys, "argv", ["backup.py", "--timestamp", "2026-01-02T05:04:05+02:00"])
    asked = []

    def export(target, timestamp):
        asked.append(timestamp)
        fake_export([("pc-1", "Till 1", KEY, None, None)])(target, timestamp)

    monkeypatch.setattr(backup, "export", export)
    backup.main()
    assert asked == ["2026-01-02T03:04:05Z"]
    assert [file.name for file in folder.iterdir()] == ["hub-devices-2026-01-02T030405Z.json"]
