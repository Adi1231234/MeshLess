"""What a command left running on its PC, asked as soon as the command is sent there.

Asked only after the command's end, the answer would cost every call one more round trip
(docs/findings.md)."""

import asyncio

from . import control
from .runs import OLD_PIPE
from .spare import Claim

SOON_SECONDS = 10  # how long a call waits for the PC to say what its command left


class Left:
    """The question about one command, open at the PC while the command runs."""

    def __init__(self, claim: Claim):
        self._claim = claim
        self._over: asyncio.Task[list[str] | None] | None = None

    def prepare(self) -> None:
        """The command will be sent soon. Connecting only then, the first call to a PC would wait for
        its two connections one after the other."""
        control.begin(self._claim.device)

    def ask(self) -> None:
        """The command was sent. Again when it was sent to another PowerShell: that is another run."""
        self.end()
        self._over = asyncio.create_task(_answer(self._claim))

    async def programs(self, ended: bool) -> list[str] | None:
        """What still runs, once the command `ended` or was stopped. None when the PC does not say soon
        that it is over, as when it is out of reach. With an old pipe nothing is known of them."""
        try:
            async with asyncio.timeout(SOON_SECONDS):
                return await (self._now() if ended else self._stopped())
        except TimeoutError:
            return None

    async def _now(self) -> list[str] | None:
        """The PC answers the open question only when nothing runs any more, so what does is asked too."""
        now = asyncio.create_task(_answer(self._claim, now=True))
        try:
            await asyncio.wait({self._over, now}, return_when=asyncio.FIRST_COMPLETED)
            if self._over.done() and self._over.result() is not None:
                return self._over.result()
            return await now
        finally:
            now.cancel()

    async def _stopped(self) -> list[str] | None:
        """Its programs are being ended. The open question may have been lost with the connection."""
        over = await self._over
        return await _answer(self._claim) if over is None else over

    def end(self) -> None:
        if self._over:
            self._over.cancel()


async def _answer(claim: Claim, **now: bool) -> list[str] | None:
    try:
        answer = await control.ask(claim.device, "run.wait", {"id": claim.run, **now})
    except control.Refused as refused:
        return [] if refused.code == OLD_PIPE else None
    except OSError:
        return None
    return [] if answer["over"] else [f"{p['name']} ({p['pid']})" for p in answer.get("programs", [])] or None
