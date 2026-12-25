"""A PC's line: who joins it, whose turn it is, and how a call stays in it.

A row may begin when no row of the same PC with a smaller `place` conflicts with it; two rows
conflict when either wants the PC alone. A hold begins when all its PCs are free. A row inside a
hold or a run has that one's place, so it begins at once, and a run that outlives its hold still
keeps those behind the hold waiting. Every change of the line gives the turns it made possible,
in the same transaction, and wakes them after it.
"""

import json
import sqlite3
import time
from collections.abc import Iterator, Sequence
from contextlib import contextmanager

from . import texts, win
from .asking import Ask, Target, may_wait, within
from .caller import ME, Owner
from .store import opened

BESIDE = 10  # as many as a reply names
WHY = 80  # characters
KEPT_S = 7 * 24 * 3600  # how long an ended run or hold is remembered

# What keeps the rows of the place that follows waiting.
BLOCKED = """from line m join line a on a.pc = m.pc and a.place < m.place and (a.alone or m.alone)
    where m.began is null and m.place = """


@contextmanager
def changing() -> Iterator[tuple[sqlite3.Connection, set[str]]]:
    """A transaction that changes the line, and the events to set once it is kept."""
    signals: set[str] = set()
    with opened(write=True) as db:
        yield db, signals
        _give_turns(db, signals)
    for key in signals:
        win.signal(key)


def join(ask: Ask, targets: Sequence[Target], joined: list[int]) -> set[int]:
    """Puts the call in the line of each PC. `joined` gets its rows, in the order of `targets`.
    Returns those whose turn it is at once."""
    rows: list[int] = []
    with changing() as (db, signals):
        db.execute("delete from ended where at < ?", (time.time() - KEPT_S,))
        inside = within(db, ask, targets)
        for target in targets:
            rows.append(_add(db, ask, target, inside, rows))
        begun = _give_turns(db, signals)
        may_wait(db, ask.owner, rows)
    joined.extend(rows)
    return begun.intersection(rows)


def keep(rows: Sequence[int]) -> None:
    """A tool's hold outlives the call that took it. From now on its owner is watched."""
    with changing() as (db, signals):
        for row in rows:
            for kept in db.execute("update line set pid = null where id = ? returning system", (row,)).fetchall():
                signals.add(kept["system"])


def goes_on(row: int, owner: Owner, policy: str | None, log: str | None, left: Sequence[str]) -> list[str]:
    """The call is over but its work on the PC is not, as far as we know: it becomes a run."""
    more = f", left {', '.join(left)}" if left else ""
    with changing() as (db, signals):
        run = db.execute(
            "update line set kind = 'run', pid = null, policy = coalesce(policy, ?), agent = ?, seen = ?, log = ?,"
            " why = why || ? where id = ? returning system, beside",
            (policy, owner.agent, owner.seen, log, more, row),
        ).fetchall()
        signals.update(gone["system"] for gone in run)
    return json.loads(run[0]["beside"]) if run else []  # none: freed by hand


def _add(db: sqlite3.Connection, ask: Ask, target: Target, inside: sqlite3.Row | None, before: list[int]) -> int:
    alone = inside["alone"] if inside else ask.lock == "alone"
    owner = ask.owner
    row = db.execute(
        "insert into line (pc, name, alone, kind, system, ref, pid, born, chat, chat_born, agent, seen, why)"
        " values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            *(target.pc, target.name, alone, ask.kind, ask.system, target.ref),
            *ME,
            *(owner.chat, owner.born, owner.agent, owner.seen, ask.why[:WHY]),
        ),
    ).lastrowid
    place = inside["place"] if inside else before[0] if before and ask.kind == "hold" else row
    db.execute("update line set place = ? where id = ?", (place, row))
    return row


def _give_turns(db: sqlite3.Connection, signals: set[str]) -> set[int]:
    begun = db.execute(
        f"update line as w set began = ? where began is null and not exists (select 1 {BLOCKED} w.place) returning *",
        (time.time(),),
    ).fetchall()
    for row in begun:
        signals.add(str(row["id"]))
        if row["kind"] != "hold":
            _note_beside(db, row)
    return {row["id"] for row in begun}


def _note_beside(db: sqlite3.Connection, row: sqlite3.Row) -> None:
    """What runs on a PC at the same time is told to both."""
    others = db.execute(
        "select * from line where pc = ? and began and kind != 'hold' and id != ?", (row["pc"], row["id"])
    ).fetchall()
    for told, other in [(row, other) for other in others] + [(other, row) for other in others]:
        beside = json.loads(db.execute("select beside from line where id = ?", (told["id"],)).fetchone()[0])
        if texts.label(other) not in beside and len(beside) < BESIDE:
            beside.append(texts.label(other))
            db.execute("update line set beside = ? where id = ?", (json.dumps(beside), told["id"]))
