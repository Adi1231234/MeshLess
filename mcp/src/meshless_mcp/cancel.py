"""Work that a cancelled call stops once, and then lets clean up.

mcp cancels a call through an anyio cancel scope, which cancels the call's task again at every
await until the call returns. asyncssh closes a transfer's files in `finally` blocks that wait on
the PC, and moving.py removes what a cut upload left, which waits on it too. Cancelled again and
again, neither would finish: files would stay open (Windows refuses to delete or replace an open
file) and parts would stay behind. So the work runs as a task of its own, outside that scope,
and a cancelled call cancels it once and waits for it to end.
"""

import asyncio
from collections.abc import Coroutine

import anyio


async def once[T](work: Coroutine[object, object, T]) -> T:
    task = asyncio.ensure_future(work)
    try:
        return await asyncio.shield(task)
    except asyncio.CancelledError:
        task.cancel()
        with anyio.CancelScope(shield=True):
            await asyncio.wait([task])
        if not task.cancelled():
            task.exception()  # seen: the call ends as cancelled whatever its work raised
        raise
