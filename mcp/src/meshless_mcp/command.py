"""One PowerShell command sent to one PC, with a real timeout.

This asks no one whose turn it is on the PC: it is for a call that has its turn (run.py), and for our
own short questions, which change nothing and never wait (`ask`)."""

import asyncio
import re
from collections.abc import Awaitable, Callable
from typing import TypedDict

import asyncssh

from .link import settled
from .lost import told
from .remote import command_line
from .spare import Claim, give

QUICK_SECONDS = 30  # a short command of our own: a probe, device info, a toast
# The runner's last line on stderr: the command's exit code, all 32 bits (remote/runner.ps1).
EXIT_LINE = re.compile(r"^MeshLess-exit (-?\d+)\r?\n?", re.MULTILINE)
# The runner's line when the screen went to another session after it started (remote/as_user.ps1).
_MOVED = "MeshLess-moved"


class Reply(TypedDict):
    """What a command did on one PC."""

    complete: bool  # it ended in time and reported its end
    result: str  # its output, every stream merged, or why it did not complete
    exit_code: int | None  # None when it did not complete


def failed(why: str) -> Reply:
    return {"complete": False, "result": why, "exit_code": None}


def _unfinished(why: str, output: list[str]) -> Reply:
    return failed(f"{why} Its output until then:\n{''.join(output)}")


def _exit_code(status: int, errors: str) -> tuple[int, str]:
    """The command's exit code, and stderr without the runner's line that told it. The SSH client
    keeps only 8 bits of the exit status, as on POSIX; the runner's line has the code Windows
    keeps, as PowerShell shows it (-1073741819 for a crashed program). Without that line (the
    runner did not get that far, or the PC refused the command) the status is all there is."""
    told = list(EXIT_LINE.finditer(errors))
    if not told or int(told[-1][1]) & 0xFF != status:
        return status, errors
    return int(told[-1][1]), EXIT_LINE.sub("", errors)


async def _collect(stream: asyncssh.SSHReader, into: list[str]) -> None:
    while chunk := await stream.read(65536):
        into.append(chunk)


async def send(claim: Claim, command: str, timeout: float, on_sent: Callable[[], None] = lambda: None) -> Reply:
    """`command` run in the PowerShell `claim` (spare.py) is for. `on_sent` is called once it was sent,
    and again when it had to be sent to another one.

    The command's output, every stream, comes on stdout (remote/runner.ps1). stderr carries only
    the runner's own failures, shown when there is no output, and the exit code (`_exit_code`)."""
    try:
        proc, ahead = await claim.open()
        if ahead:  # while this call waited for its turn, its connection may have died unnoticed
            await settled(claim.device)
            if proc.is_closing():
                proc, ahead = await claim.again(), False
        reply = await _run_in(proc, claim, command, timeout, on_sent)
        if reply is None and ahead:  # started ahead for a session no longer at the screen
            reply = await _run_in(await claim.again(), claim, command, timeout, on_sent)
    except (TimeoutError, OSError, asyncssh.Error) as error:
        return failed(f"could not reach {claim.device}: {error}")
    finally:
        claim.end()
    return reply or failed(f"Not run: the session at {claim.device}'s screen changed as it started. Run it again.")


async def _run_in(proc: asyncssh.SSHClientProcess, claim: Claim, command: str, timeout: float,
                  on_sent: Callable[[], None]) -> Reply | None:
    """The reply of `command` sent to `proc`, a PowerShell waiting for it (spare.py), or None
    when it did not run there because the screen went to another session."""
    output: list[str] = []
    errors: list[str] = []
    try:
        # Its stdin closes after it: a command that reads stdin gets its end, not a wait.
        claim.sent = give(proc, command_line(command))
        if claim.sent:
            on_sent()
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
    if not claim.sent and not proc.exit_status:  # nor did the PC refuse it
        raise ConnectionError("its channel ended before the command was sent")
    if proc.exit_status is None:  # the PC's SSH server reports every command's end (pipe/internal/sshd)
        return _unfinished(f"{told(claim.device, 'the command')}, so it may or may not have finished.", output)
    code, stderr = _exit_code(proc.exit_status, "".join(errors))
    if code and stderr.strip() == _MOVED:
        return None
    result = "".join(output)
    if code and not result:
        result = stderr
    return {"complete": True, "result": result, "exit_code": code}


async def ask(device: str, command: str, timeout: float = QUICK_SECONDS, as_user: bool = False) -> Reply:
    """`command`, a short one of our own that changes nothing on `device`, at once: it takes no turn."""
    return await send(Claim(device, as_user), command, timeout)


async def on_each(devices: list[str], one: Callable[[str], Awaitable[Reply]]) -> dict[str, Reply]:
    """`one` on every device at once, keyed by device: once each, however often it is named."""
    devices = list(dict.fromkeys(devices))
    replies = await asyncio.gather(*(one(device) for device in devices))
    return dict(zip(devices, replies, strict=True))
