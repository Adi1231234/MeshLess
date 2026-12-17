"""Running commands on PCs."""

from ..app import mcp
from ..run import run_many

DEFAULT_TIMEOUT_SECONDS = 90


@mcp.tool()
async def run_command(devices: list[str], command: str,
                      timeout_seconds: int = DEFAULT_TIMEOUT_SECONDS) -> dict[str, dict]:
    """Run a PowerShell command on one or more PCs at once and wait for its output.

    Any script is safe to send, of any length, multi-line, with any quoting: it travels
    as data and is parsed on the PC. It runs as a local administrator with full rights,
    in a session with no desktop, so nothing shows on the PC's screen.

    Calls are concurrent: several can run on the same PC at once, and passing many ids
    runs on all of them in parallel.

    On timeout the call returns complete=False and the command is stopped on the PC,
    together with every program it started; set timeout_seconds to cover the work. To
    start something long-lived, launch it with Start-Process and let the command end:
    what a command that ENDED started keeps running.

    If the connection to a PC is lost mid-command (say its service restarts), that PC's
    reply is complete=False with the output that arrived and a note that the command may
    or may not have finished.

    Returns, per id: "complete" (whether it finished in time and reported its end),
    "result" (its output, every stream merged) and "exit_code".
    """
    return await run_many(devices, command, timeout_seconds)


@mcp.tool()
async def run_command_as_user(devices: list[str], command: str,
                              timeout_seconds: int = DEFAULT_TIMEOUT_SECONDS) -> dict[str, dict]:
    """Run a PowerShell command as the person signed in at each PC's screen, not as SYSTEM.

    Use it when the command needs that person's context: their HKCU registry, their files
    and settings, their running programs, or something shown on their screen. It runs with
    their own rights (no administrator rights under UAC), in their home folder. Nothing
    appears on their screen unless the command itself shows something.

    Works only while someone is signed in (a locked screen counts); otherwise that PC's
    reply says so and the command does not run. Everything else (concurrency, timeout,
    output, Start-Process) is exactly as in run_command.
    """
    return await run_many(devices, command, timeout_seconds, as_user=True)
