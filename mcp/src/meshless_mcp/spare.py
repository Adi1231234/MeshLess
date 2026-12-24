"""A command's PowerShell on a PC, started ahead of the call that will use it.

Starting PowerShell and the runner takes about 0.25 s on a PC (docs/findings.md). So each PC keeps
one ready per account (SYSTEM, the person at the screen): a call takes it and waits only for its
command, and the next one starts meanwhile. One left unused for IDLE_SECONDS is closed, so a PC no
one calls keeps no PowerShell waiting: closing its channel ends it on the PC
(pipe/internal/sshd/cut.go), as a lost connection does.
"""

import asyncio
import contextlib
from typing import NamedTuple
from uuid import uuid4

import asyncssh

from .held import Held
from .link import channel
from .remote import LAUNCH, runner_line

IDLE_SECONDS = 600
# Tells the SSH server inside MeshLess-pipe that the command comes after the runner's line, so the
# PC's log counts it from there and has nothing for one never used; and asks it to run as the
# person at the screen (docs/protocol.md).
_AHEAD = {"MESHLESS_AHEAD": "1"}
_AS_USER = {**_AHEAD, "MESHLESS_AS": "user"}
# The pipe shows only the start of a title; more is not sent, so a long command's title stays far
# inside one SSH packet.
TITLE_CHARS = 1000


class _Ahead(NamedTuple):
    run: str
    opening: asyncio.Task
    expiry: asyncio.TimerHandle


_ahead: dict[tuple[str, bool], _Ahead] = {}
_held = Held()


class Claim:
    """The PowerShell of one call to one PC, made before the call waits for its turn there: the
    line keeps the id of its run (runs.py), and a PowerShell started ahead has one already.

    `show`, the command, (as the person at the screen) shows it in a window on their screen titled
    with it until it ends. `detach` runs it without a connection (background.py). Neither takes one
    started ahead: that has no window, and is a run that ends with its connection."""

    def __init__(self, device: str, as_user: bool = False, show: str | None = None, detach: bool = False):
        self.device = device
        self.sent = False  # whether a command was sent: only then may one run
        self._as_user, self._show, self._detach = as_user or show is not None, show, detach
        self._key = (device, self._as_user)
        self._own = show is not None or detach
        self._ahead = None if self._own else _ahead.pop(self._key, None)
        self.first = self.run = self._ahead.run if self._ahead else uuid4().hex

    async def open(self) -> tuple[asyncssh.SSHClientProcess, bool]:
        """A PowerShell waiting for the command, and whether it was started ahead. One that could
        not start, or ended since (its connection was lost, it waited too long), is replaced by a
        new one. The one for the next call starts now."""
        if not self._own and self._key not in _ahead:
            _start_ahead(self._key)
        if self._ahead is None:
            return await self._fresh(), False
        self._ahead.expiry.cancel()
        if not self._ahead.opening.cancelling():
            with contextlib.suppress(OSError, asyncssh.Error):  # a new one tells why, or works now
                proc = await self._ahead.opening
                if not proc.is_closing():
                    return proc, True
        return await self.again(), False

    async def again(self) -> asyncssh.SSHClientProcess:
        """A new PowerShell in place of the one started ahead. It is a run of its own."""
        self.run = second(self.first)
        return await self._fresh()

    def end(self) -> None:
        """Ends the one started ahead, once this call is over or was given up."""
        if self._ahead is not None:
            self._ahead.expiry.cancel()
            _discard(self._ahead.opening)

    async def _fresh(self) -> asyncssh.SSHClientProcess:
        return await fresh(self.device, self._as_user, self.run, self._show, self._detach)


def second(run: str) -> str:
    """The id of the run that takes the place of `run`, whose PowerShell was started ahead."""
    return f"{run}-b"


def _env(as_user: bool, run: str, show: str | None = None, detach: bool = False) -> dict[str, str]:
    env = {**(_AS_USER if as_user else _AHEAD), "MESHLESS_RUN": run}
    if show is not None:
        env |= {"MESHLESS_SHOW": "1", "MESHLESS_TITLE": show[:TITLE_CHARS]}
    return env | {"MESHLESS_DETACH": "1"} if detach else env


async def fresh(device: str, as_user: bool, run: str, show: str | None = None,
                detach: bool = False) -> asyncssh.SSHClientProcess:
    """A new PowerShell on `device`, its runner sent: it gets ready, then waits for the command."""
    proc = await channel(device, lambda conn: conn.create_process(
        LAUNCH, env=_env(as_user, run, show, detach), encoding="utf-8", errors="replace"))
    give(proc, runner_line(as_user))
    return proc


def give(proc: asyncssh.SSHClientProcess, text: str) -> bool:
    """`text` written to the stdin of `proc`, and whether it could be: a PC that refuses to start a
    program closes the channel at once, often before this is written. It said why first, and `proc`
    still holds that and the exit code."""
    if proc.is_closing():
        return False
    proc.stdin.write(text)
    return True


def _start_ahead(key: tuple[str, bool]) -> None:
    run = uuid4().hex
    opening = _held.keep(fresh(*key, run))
    _ahead[key] = _Ahead(run, opening, asyncio.get_running_loop().call_later(IDLE_SECONDS, _expire, key, opening))


def _expire(key: tuple[str, bool], opening: asyncio.Task) -> None:
    """Also for a call that still waits for its turn, which then starts a new one."""
    if key in _ahead and _ahead[key].opening is opening:
        del _ahead[key]
    _discard(opening)


def _discard(opening: asyncio.Task) -> None:
    if not opening.done():
        opening.cancel()
    elif not opening.cancelled() and opening.exception() is None:
        opening.result().close()


async def close_all() -> None:
    """Every PowerShell started ahead closed, before the connections close."""
    for ahead in _ahead.values():
        ahead.expiry.cancel()
        _discard(ahead.opening)
    _ahead.clear()
    await _held.all_ended()
