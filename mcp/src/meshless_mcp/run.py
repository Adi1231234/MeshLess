"""Running one PowerShell command on one PC, with a real timeout."""

import asyncio

import asyncssh

from .link import connect, forget
from .remote import LAUNCH, stdin_for

STOP_SECONDS = 10  # for the PC to end a timed-out command once its stdin closes
# Asks the SSH server inside meshless-pipe to run the command as the person at the screen.
_AS_USER = {"MESHLESS_AS": "user"}


async def _collect(stream, into: list[str]) -> None:
    while chunk := await stream.read(65536):
        into.append(chunk)


def _unreachable(device: str, error: BaseException) -> dict:
    return {"complete": False, "result": f"could not reach {device}: {error}", "exit_code": None}


async def _start(device: str, as_user: bool) -> asyncssh.SSHClientProcess:
    """The command's process on `device`: its channel open, nothing sent to it yet.

    A PC that lost power or its network could not say it was going, so its connection looks
    alive until the path has been silent for a while. When that connection turns out closed
    while the channel opens, the command has not run: it gets a new connection and one more try."""
    for attempt in range(2):
        conn = await connect(device)
        try:
            return await conn.create_process(LAUNCH, env=_AS_USER if as_user else (),
                                             encoding="utf-8", errors="replace")
        except (asyncssh.ChannelOpenError, asyncssh.ConnectionLost):
            if attempt or not conn.is_closed():
                raise
            forget(device, conn)
    raise AssertionError("unreachable")


async def run(device: str, command: str, timeout: float, as_user: bool = False) -> dict:
    """{"complete", "result", "exit_code"} for `command` run on `device`, as SYSTEM or, with
    `as_user`, as the person signed in at its screen.

    The command's output, every stream, comes on stdout (remote/runner.ps1). powershell.exe's
    own stderr carries only its serialized progress and errors (CLIXML), so it is shown only
    when the runner itself failed. On timeout stdin is closed: the PC then stops the command
    with everything it started, and the channel ends."""
    try:
        proc = await _start(device, as_user)
    except (OSError, asyncssh.Error, asyncio.TimeoutError) as error:
        return _unreachable(device, error)
    proc.stdin.write(stdin_for(command))  # stdin stays open: closing it stops the command
    output: list[str] = []
    errors: list[str] = []
    reading = asyncio.gather(_collect(proc.stdout, output), _collect(proc.stderr, errors))
    try:
        await asyncio.wait_for(proc.wait_closed(), timeout)
    except asyncio.TimeoutError:
        proc.stdin.write_eof()
        try:
            await asyncio.wait_for(proc.wait_closed(), STOP_SECONDS)
        except asyncio.TimeoutError:
            proc.close()
        reading.cancel()
        return {"complete": False, "exit_code": None,
                "result": f"Timed out after {timeout:g} s and was stopped, with everything it "
                          f"started. Its output until then:\n{''.join(output)}"}
    await reading
    result = "".join(output)
    if proc.exit_status and not result:
        result = "".join(errors)
    return {"complete": True, "result": result, "exit_code": proc.exit_status}


async def run_many(devices: list[str], command: str, timeout: float,
                   as_user: bool = False) -> dict[str, dict]:
    """`run` on every device at once, keyed by device."""
    replies = await asyncio.gather(*(run(d, command, timeout, as_user) for d in devices))
    return dict(zip(devices, replies))
