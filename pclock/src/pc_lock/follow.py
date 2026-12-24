"""What a server does for as long as it lives: follows its runs, and ends what an agent left behind."""

import asyncio
import logging
from collections.abc import Awaitable
from pathlib import Path
from typing import Protocol, TypeVar

from . import agent, ending, look, texts, win
from .caller import Owner
from .cancel import surely
from .look import Work

T = TypeVar("T")


class Runs(Protocol):
    """How a server asks a PC about a run. `ref` is what it gave to `Target`."""

    async def wait(self, ref: str) -> tuple[int | None, str]:
        """Returns the exit code and the end of the log, once the PC says that nothing of it is left."""

    async def stop(self, ref: str) -> None:
        """Ends it with everything it started. May be called again."""


async def follow(system: str, runs: Runs) -> None:
    """Goes on until it is cancelled. Of all who follow a system, in any process, one does the work;
    the next one takes it over when that one ends or is killed, so that no change is lost with it."""
    tasks: dict[Work, asyncio.Task[bool]] = {}
    async with win.only_one(system):
        await surely(ending.wake_all)
        with win.event(system) as changed:
            try:
                while True:
                    wanted = await asyncio.to_thread(look.work, system)
                    for work in [work for work, task in tasks.items() if work not in wanted or _failed(task)]:
                        tasks.pop(work).cancel()
                    for work in wanted - tasks.keys():
                        tasks[work] = asyncio.create_task(_do(work, runs))
                    await win.any_set(changed)
            finally:
                for task in tasks.values():
                    task.cancel()
                await asyncio.gather(*tasks.values(), return_exceptions=True)


async def followed(system: str, runs: Runs, work: Awaitable[T]) -> T:
    """What `work` returned, a server's whole life or a script's, with `follow` beside it. If the
    following fails, so does the work: nobody would hear from the PCs any more."""
    working, following = asyncio.ensure_future(work), asyncio.create_task(follow(system, runs))
    try:
        await asyncio.wait((working, following), return_when=asyncio.FIRST_COMPLETED)
        return await (working if working.done() else following)
    finally:
        for task in (working, following):
            task.cancel()
        await asyncio.gather(working, following, return_exceptions=True)


def _failed(task: asyncio.Task[bool]) -> bool:
    return task.done() and (task.cancelled() or not task.result())


async def _do(work: Work, runs: Runs) -> bool:
    try:
        if work.what == "watch":
            await _watch(work.owner)
        elif work.what == "bury":
            with win.running(work.owner.chat, work.owner.born) as process:
                if process:
                    await win.any_set(process)
            await surely(ending.bury, work.owner.chat, work.owner.born)
        elif work.what == "stop":
            await runs.stop(work.ref)
        else:
            await surely(ending.finish, work.row, *await runs.wait(work.ref))
    except Exception:
        logging.getLogger(__name__).exception("%s failed; the next change of the line tries it again", work)
        return False
    return True


async def _watch(owner: Owner) -> None:
    """Ends what this agent has when it ends, or if it is not known, when its chat does."""
    with win.running(owner.chat, owner.born) as chat:
        if chat:
            if owner.agent:
                await _turns(owner, chat)
            await win.any_set(chat)
    await surely(ending.owner_ended, owner, None, texts.CLOSED)


async def _turns(owner: Owner, chat: "win.pywintypes.HANDLE") -> None:
    """Returns when the chat closed, or when its files cannot be read: then only its process counts."""
    read = owner.seen
    try:
        with win.changes(Path(owner.agent).parent, deep=False) as changed:
            while not win.is_set(chat):
                ends, read = await asyncio.to_thread(agent.ends, owner.agent, read)
                for stopped, at in ends:
                    await surely(ending.owner_ended, owner, at, texts.STOPPED if stopped else texts.TURN)
                await changed(chat)
    except agent.UNREADABLE as error:
        logging.getLogger(__name__).warning("the turns of an agent cannot be followed: %r", error)
