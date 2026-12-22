"""Running one PowerShell command on one PC, with a real timeout."""

import asyncio
import re
from collections.abc import Awaitable, Callable
from typing import TypedDict

import asyncssh

from . import spare
from .lost import told
from .remote import command_line

QUICK_SECONDS = 30  # a short command of our own: a probe, device info, a toast
# The runner's last line on stderr: the command's exit code, all 32 bits (remote/runner.ps1).
_EXIT_LINE = re.compile(r"^MeshLess-exit (-?\d+)\r?\n?", re.MULTILINE)
# The runner's line when the screen went to another session after it started (remote/as_user.ps1).
_MOVED = "MeshLess-moved"


class Reply(TypedDict):
    """What a command did on one PC."""

    complete: bool  # it ended in time and reported its end
    result: str  # its output, every stream merged, or why it did not complete
    exit_code: int | None  # None when it did not complete


def _reply(result: str, exit_code: int | None = None) -> Reply:
    return {"complete": exit_code is not None, "result": result, "exit_code": exit_code}


def _unfinished(why: str, output: list[str]) -> Reply:
    return _reply(f"{why} Its output until then:\n{''.join(output)}")


def _exit_code(status: int, errors: str) -> tuple[int, str]:
    """The command's exit code, and stderr without the runner's line that told it. The SSH client
    keeps only 8 bits of the exit status, as on POSIX; the runner's line has the code Windows
    keeps, as PowerShell shows it (-1073741819 for a crashed program). Without that line (the
    runner did not get that far, or the PC refused the command) the status is all there is."""
    told = list(_EXIT_LINE.finditer(errors))
    if not told or int(told[-1][1]) & 0xFF != status:
        return status, errors
    return int(told[-1][1]), _EXIT_LINE.sub("", errors)


async def _collect(stream: asyncssh.SSHReader, into: list[str]) -> None:
    while chunk := await stream.read(65536):
        into.append(chunk)


async def run(device: str, command: str, timeout: float, as_user: bool = False,
              show: bool = False) -> Reply:
    """`command` run on `device`, as SYSTEM or, with `as_user`, as the person signed in at its screen.
    `show` (as that person) also shows it in a window on their screen until it ends.

    The command's output, every stream, comes on stdout (remote/runner.ps1). stderr carries only
    the runner's own failures, shown when there is no output, and the exit code (`_exit_code`)."""
    shown = command if show else None
    try:
        proc, ahead = await spare.take(device, as_user or show, shown)
        reply = await _run_in(proc, device, command, timeout)
        if reply is None and ahead:  # started ahead for a session no longer at the screen
            reply = await _run_in(await spare.fresh(device, as_user or show, shown), device, command, timeout)
    except (TimeoutError, OSError, asyncssh.Error) as error:
        return _reply(f"could not reach {device}: {error}")
    return reply or _reply(f"Not run: the session at {device}'s screen changed as it started. Run it again.")


async def _run_in(proc: asyncssh.SSHClientProcess, device: str, command: str, timeout: float) -> Reply | None:
    """The reply of `command` sent to `proc`, a PowerShell waiting for it (spare.py), or None
    when it did not run there because the screen went to another session."""
    output: list[str] = []
    errors: list[str] = []
    try:
        # Its stdin closes after it: a command that reads stdin gets its end, not a wait.
        proc.stdin.write(command_line(command))
        proc.stdin.write_eof()
        # A connection lost mid-command ends both streams with its error; the missing exit status
        # below is what reports it, so the error itself is only collected here.
        reading = asyncio.gather(_collect(proc.stdout, output), _collect(proc.stderr, errors),
                                 return_exceptions=True)
        try:
            await asyncio.wait_for(proc.wait_closed(), timeout)
            await reading
        finally:
            reading.cancel()
    except TimeoutError:
        return _unfinished(f"Timed out after {timeout:g} s and was stopped, with everything it started.", output)
    finally:
        # Also on a timeout or when this call is cancelled (its client gave up on it): the PC ends
        # the command with everything it started once its channel closes (pipe/internal/sshd/cut.go).
        proc.close()
    if proc.exit_status is None:  # the PC's SSH server reports every command's end (pipe/internal/sshd)
        return _unfinished(f"{told(device, 'the command')}, so it may or may not have finished.", output)
    code, stderr = _exit_code(proc.exit_status, "".join(errors))
    if code and stderr.strip() == _MOVED:
        return None
    result = "".join(output)
    if code and not result:
        result = stderr
    return _reply(result, code)


async def run_many(devices: list[str], command: str, timeout: float,
                   as_user: bool = False, show: bool = False) -> dict[str, Reply]:
    """`run` on every device (`on_each`)."""
    return await on_each(devices, lambda device: run(device, command, timeout, as_user, show))


async def on_each(devices: list[str], one: Callable[[str], Awaitable[Reply]]) -> dict[str, Reply]:
    """`one` on every device at once, keyed by device: once each, however often it is named."""
    devices = list(dict.fromkeys(devices))
    replies = await asyncio.gather(*(one(device) for device in devices))
    return dict(zip(devices, replies, strict=True))
