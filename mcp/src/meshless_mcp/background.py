"""A command that goes on by itself on the PC, whatever happens to the call or the connection."""

from pc_lock import Turn

from . import runs
from .command import Reply, failed, send
from .spare import Claim

START_SECONDS = 120  # for the PC to start it


async def start(claim: Claim, command: str, turn: Turn) -> Reply:
    """Starts `command`: the PC answers with the path of the log it writes to (docs/protocol.md, Runs)."""
    if not await runs.supported(claim):
        return failed(
            "Not run: the MeshLess version on this PC cannot run a command in the background. "
            "Leave out `background` and give it a long timeout_seconds."
        )
    reply = await send(claim, command, START_SECONDS)
    if reply["exit_code"] == 0:
        log = reply["result"].strip()
        turn.goes_on(log)
        return failed(f"Started. Its log on the PC: {log}")
    if reply["complete"]:  # the PC said why it could not
        turn.over()
    return reply
