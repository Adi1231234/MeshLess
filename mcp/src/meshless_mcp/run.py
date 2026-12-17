"""Running one PowerShell command on one PC, with a real timeout."""

import asyncio

import asyncssh

from .link import connect, forget
from .remote import LAUNCH, stdin_for

QUICK_SECONDS = 30  # a short command of our own: a probe, device info, power, a toast
STOP_SECONDS = 10  # for the PC to end a timed-out command once its stdin closes
# Asks the SSH server inside MeshLess-pipe to run the command as the person at the screen.
_AS_USER = {"MESHLESS_AS": "user"}


async def _collect(stream: asyncssh.SSHReader, into: list[str]) -> None:
    while chunk := await stream.read(65536):
        into.append(chunk)


def _unreachable(device: str, error: BaseException) -> dict:
    return {"complete": False, "result": f"could not reach {device}: {error}", "exit_code": None}


def _unfinished(why: str, output: list[str]) -> dict:
    return {"complete": False, "exit_code": None, "result": f"{why} Its output until then:\n{''.join(output)}"}


async def _open(conn: asyncssh.SSHClientConnection, as_user: bool) -> asyncssh.SSHClientProcess:
    return await conn.create_process(LAUNCH, env=_AS_USER if as_user else (),
                                     encoding="utf-8", errors="replace")


async def _start(device: str, as_user: bool) -> asyncssh.SSHClientProcess:
    """The command's process on `device`: its channel open, nothing sent to it yet.

    A PC that lost power or its network could not say it was going, so its connection looks
    alive until the path has been silent for a while. When that connection turns out closed
    while the channel opens, the command has not run: it gets a new connection and one more try."""
    conn = await connect(device)
    try:
        return await _open(conn, as_user)
    except (asyncssh.ChannelOpenError, asyncssh.ConnectionLost):
        if not conn.is_closed():
            raise
        forget(device, conn)
    return await _open(await connect(device), as_user)


async def _stop(proc: asyncssh.SSHClientProcess) -> None:
    """Closes stdin, so the PC stops the command with everything it started, and waits for that."""
    proc.stdin.write_eof()
    try:
        await asyncio.wait_for(proc.wait_closed(), STOP_SECONDS)
    except TimeoutError:
        proc.close()


async def run(device: str, command: str, timeout: float, as_user: bool = False) -> dict:
    """{"complete", "result", "exit_code"} for `command` run on `device`, as SYSTEM or, with
    `as_user`, as the person signed in at its screen.

    The command's output, every stream, comes on stdout (remote/runner.ps1). powershell.exe's
    own stderr carries only its serialized progress and errors (CLIXML), so it is shown only
    when the runner itself failed."""
    try:
        proc = await _start(device, as_user)
        proc.stdin.write(stdin_for(command))  # stdin stays open: closing it stops the command
    except (TimeoutError, OSError, asyncssh.Error) as error:
        return _unreachable(device, error)
    output: list[str] = []
    errors: list[str] = []
    # A connection lost mid-command ends both streams with its error; the missing exit status
    # below is what reports it, so the error itself is only collected here.
    reading = asyncio.gather(_collect(proc.stdout, output), _collect(proc.stderr, errors),
                             return_exceptions=True)
    try:
        await asyncio.wait_for(proc.wait_closed(), timeout)
    except TimeoutError:
        await _stop(proc)
        reading.cancel()
        return _unfinished(f"Timed out after {timeout:g} s and was stopped, with everything it started.", output)
    await reading
    if proc.exit_status is None:  # the PC's SSH server reports every command's end (pipe/internal/sshd)
        return _unfinished(f"The connection to {device} was lost before the command ended, so it may "
                           "or may not have finished.", output)
    result = "".join(output)
    if proc.exit_status and not result:
        result = "".join(errors)
    return {"complete": True, "result": result, "exit_code": proc.exit_status}


async def run_many(devices: list[str], command: str, timeout: float,
                   as_user: bool = False) -> dict[str, dict]:
    """`run` on every device at once, keyed by device."""
    replies = await asyncio.gather(*(run(d, command, timeout, as_user) for d in devices))
    return dict(zip(devices, replies, strict=True))
