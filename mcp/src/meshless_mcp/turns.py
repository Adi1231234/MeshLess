"""One thing done on each of several PCs, on each when it is this call's turn there (pc_lock)."""

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import replace

import asyncssh
from pc_lock import Caller, Refused, Target, Turn, check, using

from . import cancel
from .following import heard
from .pcs import SYSTEM, reachable

type Note = dict[str, list[str] | str | None]


async def each[T](  # noqa: PLR0913 - what `using` takes, and what to do
    devices: list[str],
    lock: str,
    why: str,
    one: Callable[[str, Turn], Awaitable[T]],
    *,
    ref: Callable[[str], str] | None = None,
    background: str | None = None,
    caller: Caller | None = None,
) -> dict[str, tuple[T, Note] | Exception]:
    """What `one` returned for each PC and what the line has to say of it, or why it failed there:
    one PC's failure does not lose what was done on the others. `ref` names the run a call starts."""
    check(lock)

    async def in_turn(device: str, turn: Turn) -> tuple[T, Note]:
        async with turn:
            value = await one(device, turn)
        return value, turn.note()

    async def everywhere() -> dict[str, tuple[T, Note] | Exception]:
        found = await reachable(devices)
        targets = {device: replace(target, ref=ref and ref(device))
                   for device, target in found.items() if isinstance(target, Target)}
        if not targets:
            return found
        if len({target.pc for target in targets.values()}) < len(targets):
            raise RuntimeError("two of these ids are the same Windows installation: use one call for each")
        async with using(SYSTEM, list(targets.values()), lock, why, background=background, caller=caller) as turns:
            ended = await asyncio.gather(
                *(in_turn(device, turns[target.pc]) for device, target in targets.items()), return_exceptions=True
            )
        for value in ended:
            if isinstance(value, BaseException) and not isinstance(value, (OSError, Refused, asyncssh.Error)):
                raise value
        return found | dict(zip(targets, ended, strict=True))

    return await cancel.once(heard(everywhere()))
