"""Running one PowerShell command on one PC, with a real timeout."""

import asyncio
import contextlib
from typing import TypedDict

import asyncssh

from .link import channel
from .remote import LAUNCH, stdin_for

QUICK_SECONDS = 30  # a short command of our own: a probe, device info, power, a toast
STOP_SECONDS = 10  # for the PC to end a timed-out command once its stdin closes
# Asks the SSH server inside MeshLess-pipe to run the command as the person at the screen.
_AS_USER = {"MESHLESS_AS": "user"}


class Reply(TypedDict):
    """What a command did on one PC."""

    complete: bool  # it ended in time and reported its end
    result: str  # its output, every stream merged, or why it did not complete
    exit_code: int | None  # None when it did not complete


def _reply(result: str, exit_code: int | None = None) -> Reply:
    return {"complete": exit_code is not None, "result": result, "exit_code": exit_code}


def _unfinished(why: str, output: list[str]) -> Reply:
    return _reply(f"{why} Its output until then:\n{''.join(output)}")


async def _collect(stream: asyncssh.SSHReader, into: list[str]) -> None:
    while chunk := await stream.read(65536):
        into.append(chunk)


async def _start(device: str, as_user: bool) -> asyncssh.SSHClientProcess:
    """The command's process on `device`: its channel open, nothing sent to it yet."""
    return await channel(device, lambda conn: conn.create_process(
        LAUNCH, env=_AS_USER if as_user else (), encoding="utf-8", errors="replace"))


async def _stop(proc: asyncssh.SSHClientProcess) -> None:
    """Closes stdin, so the PC stops the command with everything it started, and waits for that."""
    proc.stdin.write_eof()
    with contextlib.suppress(TimeoutError):
        await asyncio.wait_for(proc.wait_closed(), STOP_SECONDS)


async def run(device: str, command: str, timeout: float, as_user: bool = False) -> Reply:
    """`command` run on `device`, as SYSTEM or, with `as_user`, as the person signed in at its screen.

    The command's output, every stream, comes on stdout (remote/runner.ps1). powershell.exe's
    own stderr carries only its serialized progress and errors (CLIXML), so it is shown only
    when the runner itself failed."""
    try:
        proc = await _start(device, as_user)
        proc.stdin.write(stdin_for(command, as_user))  # stdin stays open: closing it stops the command
    except (TimeoutError, OSError, asyncssh.Error) as error:
        return _reply(f"could not reach {device}: {error}")
    output: list[str] = []
    errors: list[str] = []
    # A connection lost mid-command ends both streams with its error; the missing exit status
    # below is what reports it, so the error itself is only collected here.
    reading = asyncio.gather(_collect(proc.stdout, output), _collect(proc.stderr, errors),
                             return_exceptions=True)
    try:
        await asyncio.wait_for(proc.wait_closed(), timeout)
        await reading
    except TimeoutError:
        await _stop(proc)
        return _unfinished(f"Timed out after {timeout:g} s and was stopped, with everything it started.", output)
    finally:
        # Also when this call is cancelled (its client gave up on it): the closed channel closes
        # the command's stdin on the PC, which stops it. After a normal end both do nothing.
        proc.close()
        reading.cancel()
    if proc.exit_status is None:  # the PC's SSH server reports every command's end (pipe/internal/sshd)
        return _unfinished(f"The connection to {device} was lost before the command ended, so it may "
                           "or may not have finished.", output)
    result = "".join(output)
    if proc.exit_status and not result:
        result = "".join(errors)
    return _reply(result, proc.exit_status)


async def run_many(devices: list[str], command: str, timeout: float,
                   as_user: bool = False) -> dict[str, Reply]:
    """`run` on every device at once, keyed by device."""
    replies = await asyncio.gather(*(run(d, command, timeout, as_user) for d in devices))
    return dict(zip(devices, replies, strict=True))
