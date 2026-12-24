"""Questions to the shared file that do not change the line."""

import asyncio
import sqlite3
from dataclasses import dataclass

from . import texts
from .asking import known
from .caller import ME, Owner
from .line import BLOCKED
from .store import opened


@dataclass(frozen=True)
class Work:
    """Something a server does for as long as the file asks for it (follow.py)."""

    what: str  # wait, stop, watch or bury
    row: int = 0  # the run; or the newest row of who is watched, so that each new one starts a new watch
    ref: str | None = None
    owner: Owner | None = None  # who is watched; or the process to bury once it died


def ahead(row: int) -> list[sqlite3.Row] | None:
    """What a waiting row waits for; none: its turn came. None: the row is gone."""
    with opened() as db:
        mine = db.execute("select place, began from line where id = ?", (row,)).fetchone()
        if mine is None:
            return None
        if mine["began"]:
            return []
        return db.execute(f"select distinct a.* {BLOCKED} ? order by a.place, a.id", (mine["place"],)).fetchall()


def ended(what: str) -> sqlite3.Row | None:
    """How a run or hold ended; None: it goes on."""
    with opened() as db:
        rows, how = known(db, what)
    if not rows and how is None:
        raise texts.Refused(texts.over(what, None))
    return None if rows else how


def work(system: str) -> set[Work]:
    """What the server of `system` has to do now."""
    with opened() as db:
        runs = db.execute("select id, ref, policy from line where system = ? and kind = 'run'", (system,)).fetchall()
        owners = db.execute(
            "select max(id), chat, chat_born, agent, min(seen) from line where system = ? and"
            " (kind = 'hold' or kind = 'run' and policy is not 'stop' and policy is not 'until_done')"
            " group by chat, chat_born, agent",
            (system,),
        ).fetchall()
        processes = db.execute("select distinct pid, born from line where pid is not null").fetchall()
    return {
        *(Work("wait", run["id"], run["ref"]) for run in runs),
        *(Work("stop", run["id"], run["ref"]) for run in runs if run["policy"] == "stop"),
        *(Work("watch", newest, owner=Owner(*owner)) for newest, *owner in owners),
        *(Work("bury", owner=Owner(*process)) for process in processes if tuple(process) != ME),
    }


def lines() -> dict[tuple[str, str], list[sqlite3.Row]]:
    """All rows, by the PC's key and name."""
    with opened() as db:
        rows = db.execute("select * from line order by place, id").fetchall()
    found: dict[tuple[str, str], list[sqlite3.Row]] = {}
    names = {row["pc"]: row["name"] for row in reversed(rows)}  # one name, though the systems' may differ
    for row in rows:
        found.setdefault((row["pc"], names[row["pc"]]), []).append(row)
    return found


async def in_use(system: str) -> dict[str, str]:
    """For each device of `system` that is in use: who has it and how many wait."""

    def read() -> dict[str, str]:
        with opened() as db:
            devices = db.execute("select device, pc from names where system = ?", (system,)).fetchall()
        used = {pc: texts.use(rows) for (pc, _), rows in lines().items()}
        return {row["device"]: used[row["pc"]] for row in devices if row["pc"] in used}

    return await asyncio.to_thread(read)


async def pc_key(system: str, device: str) -> str | None:
    """The PC's key, if this device was seen before."""

    def read() -> str | None:
        with opened() as db:
            row = db.execute("select pc from names where system = ? and device = ?", (system, device)).fetchone()
        return row and row["pc"]

    return await asyncio.to_thread(read)


async def remember(system: str, device: str, pc: str, name: str) -> None:
    """Which PC a device is. Writes only what is new."""
    values = (system, device, pc, name)

    def write() -> None:
        with opened() as db:
            known = db.execute("select 1 from names where (system, device, pc, name) = (?, ?, ?, ?)", values).fetchone()
        if not known:
            with opened(write=True) as db:
                db.execute("insert or replace into names values (?, ?, ?, ?)", values)

    await asyncio.to_thread(write)
