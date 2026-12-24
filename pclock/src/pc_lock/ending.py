"""How calls, runs and holds end, and what becomes of the rows of a process that died."""

import json
import sqlite3
import time
from collections.abc import Sequence

from . import texts
from .asking import owned
from .caller import Owner
from .line import changing
from .texts import public

LOG = 4000  # characters kept of a run's log


def leave(rows: Sequence[int]) -> list[str]:
    """Ends calls and waiting holds. Returns what ran beside them."""
    beside: list[str] = []
    with changing() as (db, signals):
        for row in rows:
            for gone in _end(db, signals, "id = ?", (row,), texts.ITSELF):
                beside += json.loads(gone["beside"])
    return beside


def finish(run: int, code: int | None, log: str) -> None:
    """The PC said that nothing of this run is left."""
    with changing() as (db, signals):
        _end(db, signals, "id = ?", (run,), texts.ITSELF, (code, log))


def release(what: str, owner: Owner) -> None:
    """Ends a hold, or stops counting a run."""
    with changing() as (db, signals):
        ids = [row["id"] for row in owned(db, what, owner)]
        _end(db, signals, "id between ? and ? and kind != 'call'", (ids[0], ids[-1]), texts.RELEASED)


def stop(run: str, owner: Owner) -> str:
    """Asks the run's own server to stop it. Returns the PC's name."""
    with changing() as (db, signals):
        row = owned(db, run, owner)[0]
        _stop(db, signals, "id = ?", (row["id"],))
        return row["name"]


def owner_ended(owner: Owner, upto: int | None, how: str) -> None:
    """The holds of a turn end with it. With a stopped agent or a closed chat its runs are stopped
    too, except those meant to go on. `upto`: where in the transcript it ended; None: the chat is gone."""
    whose = "chat = ? and chat_born = ?"
    values: tuple[object, ...] = (owner.chat, owner.born)
    if upto is not None:
        whose += " and agent = ? and seen < ?"
        values += (owner.agent, upto)
    with changing() as (db, signals):
        _end(db, signals, f"kind = 'hold' and {whose}", values, how)
        if how != texts.TURN:
            _stop(db, signals, f"kind = 'run' and policy is not 'until_done' and {whose}", values)


def bury(pid: int, born: float) -> None:
    """A process died. What it did on a PC may still run there: its server asks, once it is back."""
    dead = "pid = ? and born = ?"
    with changing() as (db, signals):
        _end(db, signals, f"kind = 'hold' and {dead}", (pid, born), texts.CLOSED)
        db.execute(f"delete from line where kind = 'call' and (began is null or ref is null) and {dead}", (pid, born))
        for row in db.execute(
            f"update line set kind = 'run', pid = null where kind = 'call' and {dead} returning system", (pid, born)
        ).fetchall():
            signals.add(row["system"])


def wake_all() -> None:
    """Wakes whoever got a turn: the one who should have may have died just before it could."""
    with changing() as (db, signals):
        signals.update(str(row["id"]) for row in db.execute("select id from line where began and pid is not null"))


def take_away(pc: str) -> list[str]:
    """Frees a PC by hand: ends the holds on it and stops the rest. Returns the runs."""
    with changing() as (db, signals):
        holds = "select place from line where kind = 'hold' and began and pc = ?"  # on their other PCs too
        _end(db, signals, f"kind = 'hold' and place in ({holds})", (pc,), texts.BY_HAND)
        db.execute("delete from line where kind = 'call' and began and ref is null and pc = ?", (pc,))
        db.execute("update line set kind = 'run', pid = null where kind = 'call' and began and pc = ?", (pc,))
        _stop(db, signals, "kind = 'run' and pc = ?", (pc,))
        return [public(row) for row in db.execute("select * from line where kind = 'run' and pc = ?", (pc,))]


def forget(run: str) -> None:
    """Removes a run whose PC does not answer."""
    with changing() as (db, signals):
        _end(db, signals, "kind = 'run' and id = ?", (run.removeprefix("r"),), texts.BY_HAND)


def _stop(db: sqlite3.Connection, signals: set[str], which: str, values: Sequence[object]) -> None:
    rows = db.execute(f"update line set policy = 'stop' where {which} returning system", values).fetchall()
    signals.update(row["system"] for row in rows)


def _end(  # noqa: PLR0913, PLR0917 - which rows, and what `ended` says of them
    db: sqlite3.Connection,
    signals: set[str],
    which: str,
    values: Sequence[object],
    how: str,
    said: tuple[int | None, str] = (None, ""),
) -> list[sqlite3.Row]:
    code, log = said
    rows = db.execute(f"delete from line where {which} returning *", values).fetchall()
    for row in rows:
        if what := public(row):
            why = texts.ASKED if how == texts.ITSELF and row["policy"] == "stop" else how
            ended = (what, row["name"], why, code, log[-LOG:], time.time())
            db.execute("insert or replace into ended values (?, ?, ?, ?, ?, ?)", ended)
            signals.update((row["system"], f"{what}-end"))
    return rows
