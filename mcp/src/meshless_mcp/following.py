"""Asking the PCs about the runs left there (pc_lock), for as long as something here goes on."""

import asyncio
from collections.abc import Coroutine

from pc_lock import follow

from .closing import close_all
from .pcs import SYSTEM
from .runs import Runs


async def followed[T](work: Coroutine[object, object, T]) -> T:
    """What `work` returned. For the whole life of a process, a server's or a script's: at its end
    everything open is closed too."""
    try:
        return await heard(work)
    finally:
        await close_all()


async def heard[T](work: Coroutine[object, object, T]) -> T:
    """What `work` returned. Meanwhile this process is there to hear from the PCs that a run is over,
    when no other one does: a call that waits for a run would else wait forever. If the following
    fails, so does the work: nobody would hear from the PCs any more."""
    working, following = asyncio.create_task(work), asyncio.create_task(follow(SYSTEM, Runs()))
    try:
        await asyncio.wait((working, following), return_when=asyncio.FIRST_COMPLETED)
        return await (working if working.done() else following)
    finally:
        for task in (working, following):
            task.cancel()
        await asyncio.gather(working, following, return_exceptions=True)
