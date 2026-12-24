"""A server that follows its runs, and the PCs it asks."""

import asyncio
import contextlib
from collections import defaultdict

from processes import pc

from pc_lock import Caller, follow, using


class Pcs:
    """The PCs a server asks: a run is over when the test, or `stop`, says so."""

    def __init__(self) -> None:
        self.over: dict[str, asyncio.Event] = defaultdict(asyncio.Event)
        self.stopped: list[str] = []
        self.asked: list[str] = []
        self.unreachable = False

    async def wait(self, ref: str) -> tuple[int | None, str]:
        self.asked.append(ref)
        if self.unreachable:
            raise ConnectionError(ref)
        await self.over[ref].wait()
        return 3, f"the log of {ref}"

    async def stop(self, ref: str) -> None:
        self.stopped.append(ref)
        self.over[ref].set()


@contextlib.asynccontextmanager
async def server():
    pcs = Pcs()
    task = asyncio.create_task(follow("test", pcs))
    try:
        yield pcs
    finally:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task


async def leaves(ref: str, background: str | None = None, caller: Caller | None = None, name: str = "") -> str:
    """A command that is over and left something, or goes on in the background. Returns the run's id."""
    async with using("test", [pc(ref, ref, name)], "shared", "it", background=background, caller=caller) as turns:
        async with turns[ref] as turn:
            if background:
                turn.goes_on("log.txt")
            else:
                turn.over(left=["setup.exe (12)"])
        return turn.note()["running"].split(":")[0].split(",")[0].split()[-1]
