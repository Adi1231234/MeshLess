"""What a PC says of the runs there: a command with every program it started (docs/protocol.md, Runs).

A run's `ref`, by which the line of a PC (pc_lock) keeps it, is the PC's id and the run's."""

import asyncio

import httpx2

from . import control, hub
from .command import EXIT_LINE
from .spare import Claim, second

SOON_SECONDS = 10  # how long a call waits for the PC to say what its command left
CONNECT_SECONDS = 60  # one wait for a PC to connect again, before it is asked anyway
HUB_AGAIN_SECONDS = 5  # until a hub out of reach is asked again
LONG_AGO = "1970-01-01T00:00:00Z"
# The error codes of `control` (docs/protocol.md).
CANNOT_TELL, NO_RECORD, OLD_PIPE = 2, 3, -32601


async def supported(claim: Claim) -> bool:
    """Whether the pipe on the PC knows runs: only then can a command go on by itself there."""
    try:
        await control.ask(claim.device, "run.wait", {"id": claim.run, "now": True})
    except control.Refused as refused:
        return refused.code != OLD_PIPE
    return True


async def left(claim: Claim, ended: bool) -> list[str] | None:
    """The programs a command left, once it `ended` or was stopped. None when the PC does not say soon
    that it is over, as when it is out of reach. With an old pipe nothing is known of them."""
    try:
        async with asyncio.timeout(SOON_SECONDS):
            answer = await control.ask(claim.device, "run.wait", {"id": claim.run} | ({"now": True} if ended else {}))
    except control.Refused as refused:
        return [] if refused.code == OLD_PIPE else None
    except OSError:
        return None
    return [] if answer["over"] else [f"{p['name']} ({p['pid']})" for p in answer.get("programs", [])] or None


class Runs:
    """How the server's `follow` (app.py) asks the PCs, for as long as it takes."""

    async def wait(self, ref: str) -> tuple[int | None, str]:
        answers = [answer for answer in await _of_both(ref, "run.wait") if answer]
        if not answers:
            return None, "The PC has no record of it."
        return _signed(answers[-1].get("exit")), EXIT_LINE.sub("", answers[-1].get("tail", ""))

    async def stop(self, ref: str) -> None:
        await _of_both(ref, "run.stop")


async def _of_both(ref: str, method: str) -> list[dict | None]:
    """The answers for the run and for the one that may have taken its place (spare.py)."""
    device, run = ref.split()
    return [await _answer(device, method, each) for each in (run, second(run))]


async def _answer(device: str, method: str, run: str) -> dict | None:
    """The PC's answer, however long the PC is away; None when it knows no such run."""
    seen = LONG_AGO
    while True:
        try:
            return await control.ask(device, method, {"id": run})
        except control.Refused as refused:
            if refused.code in (NO_RECORD, OLD_PIPE):
                return None
            if refused.code != CANNOT_TELL:
                raise
        except OSError:
            pass  # out of reach: the hub tells when it is back
        seen = await _back(device, seen)


async def _back(device: str, seen: str) -> str:
    """When `device` connected after `seen`, or `seen` when it did not for a while."""
    try:
        return await hub.connected(device, seen, CONNECT_SECONDS) or seen
    except httpx2.HTTPStatusError as error:
        if not error.response.is_server_error:
            raise
    except httpx2.TransportError:
        pass
    await asyncio.sleep(HUB_AGAIN_SECONDS)
    return seen


def _signed(code: int | None) -> int | None:
    """As PowerShell shows it, like a reply's exit code (command.py)."""
    return code - 2**32 if code is not None and code >= 2**31 else code
