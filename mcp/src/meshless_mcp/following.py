"""Asking the PCs about the runs left there (pc_lock), for as long as something here goes on."""

from collections.abc import Awaitable

import pc_lock

from .closing import close_all
from .pcs import SYSTEM
from .runs import Runs


async def followed[T](work: Awaitable[T]) -> T:
    """What `work` returned. For the whole life of a process, a server's or a script's: at its end
    everything open is closed too."""
    try:
        return await heard(work)
    finally:
        await close_all()


async def heard[T](work: Awaitable[T]) -> T:
    """What `work` returned. Meanwhile this process is there to hear from the PCs that a run is over,
    when no other one does: a call that waits for a run would else wait forever."""
    return await pc_lock.followed(SYSTEM, Runs(), work)
