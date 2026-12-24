"""One thing done on each of several devices, on each when it is this call's turn there."""

import asyncio
from collections.abc import Awaitable, Callable, Iterable, Mapping
from dataclasses import replace
from typing import TypeVar

from .asking import Target, check
from .caller import Caller
from .cancel import once
from .use import Turn, using

T = TypeVar("T")
Note = dict[str, list[str] | str | None]


async def each(  # noqa: PLR0913, PLR0917 - what `using` takes, and what to do
    system: str,
    reachable: Callable[[Iterable[str]], Awaitable[Mapping[str, Target | Exception]]],
    devices: Iterable[str],
    lock: str,
    why: str,
    one: Callable[[str, Turn], Awaitable[T]],
    *,
    ref: Callable[[str], str] | None = None,
    background: str | None = None,
    caller: Caller | None = None,
) -> dict[str, tuple[T, Note] | Exception]:
    """What `one` returned for each device and what the line has to say of it (`Turn.note`), or why it
    failed there: one device's failure does not lose what was done on the others. `reachable` finds
    each device, or says why it cannot be reached. `ref` names the run a call starts. A cancelled
    call cancels `one` once and lets it clean up."""
    check(lock)

    async def in_turn(device: str, turn: Turn) -> tuple[T, Note]:
        async with turn:
            value = await one(device, turn)
        return value, turn.note()

    async def everywhere() -> dict[str, tuple[T, Note] | Exception]:
        found = dict(await reachable(devices))
        targets = {
            device: replace(target, ref=ref and ref(device))
            for device, target in found.items()
            if isinstance(target, Target)
        }
        if not targets:
            return found
        if len({target.pc for target in targets.values()}) < len(targets):
            raise RuntimeError("two of these ids are the same Windows installation: use one call for each")
        async with using(system, list(targets.values()), lock, why, background=background, caller=caller) as turns:
            ended = await asyncio.gather(
                *(in_turn(device, turns[target.pc]) for device, target in targets.items()), return_exceptions=True
            )
        for what in ended:
            if isinstance(what, BaseException) and not isinstance(what, Exception):
                raise what
        return found | dict(zip(targets, ended, strict=True))

    return await once(everywhere())
