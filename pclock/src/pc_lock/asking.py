"""What a call asks for, and whether it may have it."""

import re
import sqlite3
from collections.abc import Sequence
from dataclasses import dataclass

from . import texts
from .caller import Owner
from .texts import Refused, public

ID = r"[hr]\d{1,18}"  # of a hold or a run


class AgentNeeded(Exception):
    """Whether this call may wait depends on which agent of the chat asks."""


@dataclass(frozen=True)
class Target:
    """One PC of a call. `ref` is what the server's `wait` and `stop` know the work there by."""

    pc: str
    name: str
    ref: str | None = None


@dataclass(frozen=True)
class Ask:
    system: str
    kind: str  # call or hold
    lock: str
    why: str
    owner: Owner


def check(lock: str, alone: bool = False) -> None:
    """Refuses a value that cannot be right. `alone`: this tool never shares a PC."""
    if not re.fullmatch(f"shared|alone|{ID}", lock):
        raise Refused(texts.LOCK)
    if alone and lock == "shared":
        raise Refused(texts.ALONE_ONLY)


def known(db: sqlite3.Connection, what: str) -> tuple[list[sqlite3.Row], sqlite3.Row | None]:
    """The rows of a hold or run, by the id agents know, and how it ended."""
    if not re.fullmatch(ID, what):
        return [], None
    column, kind = ("place", "hold") if what.startswith("h") else ("id", "run")
    rows = db.execute(f"select * from line where kind = ? and {column} = ? and began", (kind, int(what[1:]))).fetchall()
    return rows, db.execute("select * from ended where id = ?", (what,)).fetchone()


def owned(db: sqlite3.Connection, what: str, owner: Owner) -> list[sqlite3.Row]:
    """The rows of a hold or run of this chat."""
    rows, ended = known(db, what)
    if not rows:
        raise Refused(texts.over(what, ended))
    if (rows[0]["chat"], rows[0]["chat_born"]) != (owner.chat, owner.born):
        raise Refused(texts.not_yours(what))
    return rows


def within(db: sqlite3.Connection, ask: Ask, targets: Sequence[Target]) -> sqlite3.Row | None:
    """The hold or run this call runs inside, if it gave an id."""
    if ask.lock in ("shared", "alone"):
        return None
    rows = owned(db, ask.lock, ask.owner)
    if missing := [target.name for target in targets if target.pc not in {row["pc"] for row in rows}]:
        raise Refused(texts.not_there(ask.lock, ", ".join(missing)))
    return rows[0]


def may_wait(db: sqlite3.Connection, owner: Owner, rows: Sequence[int]) -> None:
    """Who holds a PC may not wait: for its own hold it would wait forever, and for another agent's
    maybe too, if that one waits for this hold."""
    mine = db.execute("select pc, began from line where id between ? and ?", (rows[0], rows[-1])).fetchall()
    if all(row["began"] for row in mine):
        return
    holds = db.execute(
        "select * from line where kind = 'hold' and id < ? and chat = ? and chat_born = ?",
        (rows[0], owner.chat, owner.born),
    ).fetchall()
    if holds and not owner.looked_up:
        raise AgentNeeded
    pcs = {row["pc"] for row in mine}
    for hold in sorted(holds, key=lambda hold: hold["pc"] not in pcs):  # one on this PC first
        if owner.agent is None or hold["agent"] is None:
            raise Refused(texts.maybe_own(public(hold)))
        if owner.agent == hold["agent"]:
            raise Refused(texts.own_hold(public(hold)) if hold["pc"] in pcs else texts.holds_another(public(hold)))
