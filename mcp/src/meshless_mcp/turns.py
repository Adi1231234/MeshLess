"""One thing done on each of several PCs, on each when it is this call's turn there (pc_lock)."""

from collections.abc import Awaitable, Callable
from typing import Any

import pc_lock
from pc_lock import Note, Turn

from .following import heard
from .pcs import SYSTEM, reachable


async def each[T](
    devices: list[str], lock: str, why: str, one: Callable[[str, Turn], Awaitable[T]], **more: Any
) -> dict[str, tuple[T, Note] | Exception]:
    """`pc_lock.each` on PCs of MeshLess; `more` is what it takes by name. It also hears from the PCs
    meanwhile, for a script with no server beside it."""
    return await pc_lock.once(heard(pc_lock.each(SYSTEM, reachable, devices, lock, why, one, **more)))
