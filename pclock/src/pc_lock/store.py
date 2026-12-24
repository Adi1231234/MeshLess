"""The one file all of this user's processes share: its tables, and a transaction on it."""

import os
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from .texts import NEWER, Refused

VERSION = 1
BUSY_S = 60  # a transaction takes about 0.1 s; SQLite itself waits for the one before

TABLES = """
create table line (
    id integer primary key autoincrement,
    place integer,          -- its turn in the PC's line; a row inside a hold or run has that one's
    pc text not null,       -- the PC's MachineGuid
    name text not null,     -- what people call it
    alone integer not null,
    kind text not null,     -- call, hold or run
    system text not null,   -- the server that can ask the PC about ref
    ref text,
    pid integer,            -- the process that waits or does the call; null: the row outlives it
    born real,
    agent text,             -- its transcript; null: only the chat is known
    seen integer not null,  -- how far that transcript was when the agent asked
    chat integer not null,  -- the chat's process
    chat_born real not null,
    policy text,            -- of a run: until_done, with_me, stop; null: left by a plain command
    why text not null,
    log text,
    beside text not null default '[]',
    began real              -- null: waits for its turn
);
create table ended (id text primary key, name text, how text, code integer, log text, at real);
create table names (system text, device text, pc text, name text, primary key (system, device));
"""


def path() -> Path:
    given = os.environ.get("PC_LOCK_FILE")
    return Path(given) if given else Path(os.environ["LOCALAPPDATA"], "pc-lock", "lock.db")


@contextmanager
def opened(write: bool = False) -> Iterator[sqlite3.Connection]:
    """One transaction: all of it is kept, or on an exception none of it."""
    path().parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path(), timeout=BUSY_S, isolation_level=None)
    db.row_factory = sqlite3.Row
    try:
        db.execute("pragma synchronous=full")  # kept through a power cut
        db.execute("pragma journal_mode=persist")  # the journal is overwritten, not deleted: much faster here
        _begin(db, write)
        yield db
        db.execute("commit")
    finally:
        db.close()  # an open transaction is rolled back


def _begin(db: sqlite3.Connection, write: bool) -> None:
    db.execute("begin immediate" if write else "begin")
    version = db.execute("pragma user_version").fetchone()[0]
    if version > VERSION:
        raise Refused(NEWER)
    if version == 0 and write:
        for statement in TABLES.split(";\n"):
            db.execute(statement)
        db.execute(f"pragma user_version={VERSION}")
    elif version == 0:
        db.execute("commit")
        with opened(write=True):
            pass
        _begin(db, write)
