"""A command's PowerShell on a PC, started ahead of the call that will use it.

Starting PowerShell and the runner takes about 0.25 s on a PC (docs/findings.md). So each PC keeps
one ready per account (SYSTEM, the person at the screen): a call takes it and waits only for its
command, and the next one starts meanwhile. Calls that come together each take the one started
before them. One left unused for IDLE_SECONDS is closed, so a PC no one calls keeps no PowerShell
waiting: closing its channel ends it on the PC (pipe/internal/sshd/cut.go), as a lost connection does.
"""

import asyncio
from typing import NamedTuple

import asyncssh

from .held import Held
from .link import channel
from .remote import LAUNCH, runner_line

IDLE_SECONDS = 600
# Tells the SSH server inside MeshLess-pipe that the command comes after the runner's line, so the
# PC's log counts it from there and has nothing for one never used; and asks it to run as the
# person at the screen, and also to show it in a window on that screen, titled with the command
# (docs/protocol.md).
_AHEAD = {"MESHLESS_AHEAD": "1"}
_AS_USER = {**_AHEAD, "MESHLESS_AS": "user"}
_SHOWN = {**_AS_USER, "MESHLESS_SHOW": "1"}
# The pipe shows only the start of a title; more is not sent, so a long command's title stays far
# inside one SSH packet.
TITLE_CHARS = 1000


class _Ahead(NamedTuple):
    opening: asyncio.Task
    expiry: asyncio.TimerHandle


_ahead: dict[tuple[str, bool], _Ahead] = {}
_held = Held()


def _env(as_user: bool, show: str | None) -> dict[str, str]:
    if show is not None:
        return {**_SHOWN, "MESHLESS_TITLE": show[:TITLE_CHARS]}
    return _AS_USER if as_user else _AHEAD


async def fresh(device: str, as_user: bool, show: str | None = None) -> asyncssh.SSHClientProcess:
    """A new PowerShell on `device`, its runner sent: it gets ready, then waits for the command.
    `show`, the command, (as the person at the screen) shows it in a window on their screen titled
    with it until it ends; None does not."""
    proc = await channel(device, lambda conn: conn.create_process(
        LAUNCH, env=_env(as_user, show), encoding="utf-8", errors="replace"))
    proc.stdin.write(runner_line(as_user or show is not None))
    return proc


async def take(device: str, as_user: bool, show: str | None = None) -> tuple[asyncssh.SSHClientProcess, bool]:
    """A PowerShell waiting for a command on `device`, and whether it was started ahead. One that
    could not start, or ended since (its connection was lost), is replaced by a new one. One to
    show is never started ahead: its window would be on the screen before its command."""
    if show is not None:
        return await fresh(device, True, show), False
    key = (device, as_user)
    ahead = _ahead.pop(key, None)
    opening = _held.keep(fresh(device, as_user))
    _ahead[key] = _Ahead(opening, asyncio.get_running_loop().call_later(IDLE_SECONDS, _expire, key, opening))
    if ahead is not None:
        ahead.expiry.cancel()
        try:
            proc = await ahead.opening
        except (TimeoutError, OSError, asyncssh.Error):
            pass  # a new one tells why, or works now
        except asyncio.CancelledError:
            _discard(ahead.opening)  # this call was given up: the one it took is no one's
            raise
        else:
            if not proc.is_closing():
                return proc, True
            proc.close()
    return await fresh(device, as_user), False


def _expire(key: tuple[str, bool], opening: asyncio.Task) -> None:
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
