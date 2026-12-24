"""Work that a cancelled call lets end in order.

mcp cancels a call through an anyio cancel scope, which cancels the call's task again at every await
until the call returns: a cleanup that awaits something would never finish. So the work runs as a
task of its own, outside that scope, and the call waits for its end.
"""

import asyncio
import contextlib
from collections.abc import Callable, Coroutine
from typing import Any, TypeVar

import anyio

T = TypeVar("T")


async def once(work: Coroutine[Any, Any, T]) -> T:
    """Cancels the work once when the call is cancelled, and lets it clean up."""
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


async def surely(work: Callable[..., T], *args: object) -> T:
    """Runs a transaction in a thread and to its end, also when the call is cancelled meanwhile."""
    task = asyncio.ensure_future(asyncio.to_thread(work, *args))
    try:
        return await asyncio.shield(task)
    except asyncio.CancelledError:
        with anyio.CancelScope(shield=True):
            while not task.done():
                with contextlib.suppress(asyncio.CancelledError):
                    await asyncio.wait([task])
        raise
