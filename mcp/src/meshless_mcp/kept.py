"""One thing per PC that its calls share: made on first use, kept until it ends, then made anew."""

import asyncio
from abc import ABC, abstractmethod
from collections.abc import Callable

from .held import Held


class Kept[T](ABC):
    """What the calls to `device` share."""

    def __init__(self, device: str):
        self.device = device
        self._now: T | None = None
        self._opening: asyncio.Task | None = None
        self._held = Held()

    @abstractmethod
    async def _open(self) -> T:
        """Makes one, and sees to it that it is forgotten (`forget`) once it ends."""

    @abstractmethod
    def _end(self, thing: T) -> None:
        """Ends one; `self._held` holds what that takes."""

    @property
    def open(self) -> bool:
        return self._now is not None

    async def connection(self) -> T:
        """The one kept, made on first use. Calls that come while it is being made share that
        one attempt and its failure: made one after another, 10 calls to a PC out of reach took
        10 attempts (measured). A call cancelled meanwhile leaves the attempt to the others."""
        self.begin()
        return self._now or await asyncio.shield(self._opening)

    def begin(self) -> None:
        """Starts making it, unless there is one or it is being made. Nobody waits here: a failure
        is only for those who ask for the connection meanwhile, and the next one tries again."""
        if self._now is None and self._opening is None:
            self._opening = self._held.keep(self._connect())

    async def _connect(self) -> T:
        try:
            self._now = await self._open()
            return self._now
        finally:
            self._opening = None

    def forget(self, thing: T) -> None:
        """Stops handing out `thing`, found ended, even before its ending is noticed."""
        if self._now is thing:
            self._now = None

    async def close(self) -> None:
        """Ends it, and waits until everything of it is gone."""
        if self._opening is not None:
            self._opening.cancel()
        if self._now is not None:
            self._end(self._now)
        await self._held.all_ended()


class PerDevice[K: Kept](dict[str, K]):
    """One of them for each PC asked for."""

    def __init__(self, make: Callable[[str], K]):
        super().__init__()
        self._make = make

    def __missing__(self, device: str) -> K:
        self[device] = self._make(device)
        return self[device]

    async def close_all(self) -> None:
        await asyncio.gather(*(kept.close() for kept in self.values()))
