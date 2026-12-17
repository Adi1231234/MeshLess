"""Tasks this process starts on its own and holds until they end."""

import asyncio
from collections.abc import Coroutine


class Held:
    """Tasks held until they end: the event loop keeps only a weak reference to a task. What one
    raised is looked at as it ends, so asyncio does not log it as never retrieved: whoever needed
    the result awaited it, and a caller that gave up no longer does."""

    def __init__(self):
        self._tasks: set[asyncio.Task] = set()

    def keep(self, coro: Coroutine) -> asyncio.Task:
        task = asyncio.create_task(coro)
        self._tasks.add(task)
        task.add_done_callback(self._ended)
        return task

    async def all_ended(self) -> None:
        """Waits until every task held has ended, also one a task ending meanwhile started."""
        while self._tasks:
            await asyncio.wait(set(self._tasks))

    def _ended(self, task: asyncio.Task) -> None:
        self._tasks.discard(task)
        if not task.cancelled():
            task.exception()
