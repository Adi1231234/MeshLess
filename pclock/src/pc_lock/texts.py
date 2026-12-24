"""Every word an agent reads from this package, the same in both servers."""

import re
import sqlite3
import sys
import time
from collections.abc import Sequence
from pathlib import Path


class Refused(RuntimeError):
    """The call was not run. The message is for the agent."""


HOW = (
    'Add lock="shared" if others may use the PC at the same time, or lock="alone" if your result would be wrong or '
    "others would be hurt (timing, installing, restarting, killing programs). For a series of calls take "
    "hold(devices, why) once and pass its id as lock."
)
LOCK = f"Not run. Every call now says whether it needs the PC to itself. {HOW}"
ALONE_ONLY = 'Not run: this always needs the PC to itself. Pass lock="alone", or the id of a hold of yours.'
NEWER = "Not run: this server's pc_lock is older than its lock file. Restart this server."
NO_PC = "Not run: no PC was given."
BACKGROUND = 'Not run: background is "until_done", "with_me" or "stays_on".'
FREED = "Not run: this call was taken out of the PC's line while it waited."
HOLD_ENDS = "with release, or when your turn ends"
HOLD_ENDS_WITH_CHAT = "ends when your chat closes; release it yourself"

# How something ended, for `over`.
TURN, STOPPED, CLOSED = "when your turn ended", "when its agent was stopped", "when its chat closed"
RELEASED, BY_HAND, ITSELF, ASKED = "with release", "by hand", "by itself", "because it was stopped"


def own_hold(hold: str) -> str:
    return f'Not run: you hold this PC yourself as {hold}. Pass lock="{hold}".'


def holds_another(hold: str) -> str:
    return (
        f"Not run: another agent has this PC, and waiting while you hold {hold} could block both of you. "
        f"Release {hold} and take both in one hold(...)."
    )


def maybe_own(hold: str) -> str:
    """The agent of the call, or of the hold, could not be found."""
    return (
        f"Not run: this call would wait, and {hold} was taken in your chat. If it is yours, pass "
        f'lock="{hold}" on its PCs, or release it and take all PCs in one hold(...). If it is another '
        f"agent's, wait for its end in a background shell and call again: {_command('wait', hold)}"
    )


def over(what: str, ended: sqlite3.Row | None) -> str:
    if ended is None:
        return f"Not run: there is no {what}. {HOW}"
    if what.startswith("r"):
        return f"Not run: {what} ended at {_clock(ended['at'])}, so the PC may be in use by others. {HOW}"
    return (
        f"Not run: {what} ended at {_clock(ended['at'])} {ended['how']}. "
        "Others may have used the PC since. Take a new hold."
    )


def not_yours(what: str) -> str:
    return f"Not run: {what} belongs to another chat."


def not_there(what: str, pc: str) -> str:
    return f"Not run: {what} is not on {pc}."


def left(run: str, programs: list[str], background: str | None) -> str:
    end = "" if background == "until_done" else ", and it is stopped if your chat closes"
    return (
        f"Still running as {run}: {', '.join(programs)}. The PC counts as in use until it ends{end}. "
        f'Meant to stay on? Call release("{run}").'
    )


def background(run: str, log: str) -> str:
    return (
        f'Running as {run}, log {log}. Call wait_run("{run}"), or run this in a background shell to be woken '
        f"when it ends: {_command('wait', run)}"
    )


def unsure(run: str, pc: str) -> str:
    return f"{pc} did not say that this ended. It counts as running as {run} until {pc} says it is over."


def stopping(run: str, pc: str) -> str:
    return f"{run} is being stopped, but {pc} has not said yet that it is over. Until then the PC counts as in use."


def meanwhile(beside: Sequence[str]) -> str:
    """The end of a one-line reply: what others did on the PC (`Turn.note()["beside"]`)."""
    return f"; meanwhile on the PC: {'; '.join(beside)}" if beside else ""


def first_word(command: str) -> str:
    """All that others may see of a command (`why`): the rest may hold a secret."""
    word = re.search(r"[\w:.\\/-]+", command)
    return word[0] if word else ""


def waiting(pc: str, ahead: list[sqlite3.Row]) -> str:
    return f"waiting for {pc}, in use: {use(ahead)}"


def use(rows: list[sqlite3.Row]) -> str:
    """Who has a PC and how many wait: "alone, 12 min, h12: timing the installer; 3 waiting"."""
    having = [row for row in rows if row["began"]]
    # A hold names what runs inside it.
    places = {row["place"]: row for row in reversed(having)}
    said = [
        f"{'alone' if row['alone'] else 'shared'}, {_minutes(row['began'])} min, {label(row)}"
        for row in reversed(places.values())
    ]
    queued = len({row["place"] for row in rows}) - len(places)
    return "; ".join([*said, *([f"{queued} waiting"] if queued else [])])


def public(row: sqlite3.Row) -> str | None:
    """The id agents know it by. A call has none."""
    return {"hold": f"h{row['place']}", "run": f"r{row['id']}"}.get(row["kind"])


def label(row: sqlite3.Row) -> str:
    return ": ".join(filter(None, [public(row), row["why"]]))


def _clock(at: float) -> str:
    return time.strftime("%H:%M", time.localtime(at))


def _minutes(since: float) -> int:
    return int((time.time() - since) // 60)


def _command(*args: str) -> str:
    """For a background shell, Git Bash too."""
    python = Path(sys.executable).with_name("python.exe").as_posix()
    return " ".join([f'"{python}"' if " " in python else python, "-m pc_lock", *args])
