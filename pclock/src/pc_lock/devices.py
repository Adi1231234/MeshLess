"""Which PC a device is. Each system knows a PC by an id of its own, so its key here is Windows' own id
of the installation, the MachineGuid: asked of the PC once, then known to every server."""

import asyncio
from collections.abc import Awaitable, Callable

from .asking import Target
from .store import opened


async def target_of(system: str, device: str, name: str, ask: Callable[[], Awaitable[str]]) -> Target:
    """`ask` reads the MachineGuid on the PC. It is called only if this device was never seen before."""
    pc = await pc_key(system, device)
    return Target(pc or await remember(system, device, await ask(), name), name)


async def pc_key(system: str, device: str) -> str | None:
    """The PC's key, if this device was seen before."""

    def read() -> str | None:
        with opened() as db:
            row = db.execute("select pc from names where system = ? and device = ?", (system, device)).fetchone()
        return row and row["pc"]

    return await asyncio.to_thread(read)


async def remember(system: str, device: str, guid: str, name: str) -> str:
    """Which PC a device is; returns its key, the same however a system wrote the id. Writes only what is new."""
    pc = guid.strip().lower()
    if not pc:  # as a key it would make one PC of all that have none
        raise ConnectionError(f"{name} did not say which Windows installation it is")
    values = (system, device, pc, name)

    def write() -> None:
        with opened() as db:
            known = db.execute("select 1 from names where (system, device, pc, name) = (?, ?, ?, ?)", values).fetchone()
        if not known:
            with opened(write=True) as db:
                db.execute("insert or replace into names values (?, ?, ?, ?)", values)

    await asyncio.to_thread(write)
    return pc
