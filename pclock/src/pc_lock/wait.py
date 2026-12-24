"""Waiting: for a turn, and for the end of a run or hold. Events wake it, nothing is asked again and again."""

import asyncio
import contextlib
import sqlite3
from collections.abc import Awaitable, Callable, Iterator
from typing import TypeVar

import anyio

from . import ending, look, texts, win
from .texts import Refused

TELL_S = 60  # Claude Code gives up on a call that says nothing for 300 s

T = TypeVar("T")


async def surely(work: Callable[..., T], *args: object) -> T:
    """Runs a transaction in a thread and to its end, even in a call that is cancelled meanwhile:
    mcp cancels a call again at every await until it returns."""
    task = asyncio.ensure_future(asyncio.to_thread(work, *args))
    try:
        return await asyncio.shield(task)
    except asyncio.CancelledError:
        with anyio.CancelScope(shield=True):
            while not task.done():
                with contextlib.suppress(asyncio.CancelledError):
                    await asyncio.wait([task])
        raise


async def turn(row: int, name: str, tell: Callable[[str], Awaitable[None]]) -> None:
    """Returns when it is this row's turn."""
    asked: set[str] = set()
    with win.event(str(row)) as woken, _telling(tell) as say:
        while ahead := await asyncio.to_thread(look.ahead, row):
            say(texts.waiting(name, ahead))
            # A server that failed to ask a PC about a run asks again when somebody waits for it.
            for system in {each["system"] for each in ahead if each["kind"] == "run"} - asked:
                asked.add(system)
                win.signal(system)
            await _woken_or_died(woken, {(each["pid"], each["born"]) for each in ahead if each["pid"]})
    if ahead is None:
        raise Refused(texts.FREED)


async def _woken_or_died(woken: "win.pywintypes.HANDLE", processes: set[tuple[int, float]]) -> None:
    with contextlib.ExitStack() as stack:
        handles = []
        for process in processes:
            handle = stack.enter_context(win.running(*process))
            if handle is None:
                await surely(ending.bury, *process)
                return
            handles.append(handle)
        await win.any_set(woken, *handles)


async def until_over(what: str, tell: Callable[[str], Awaitable[None]]) -> sqlite3.Row:
    """Returns how a run or hold ended, once it did."""
    with win.event(f"{what}-end", stays_set=True) as over, _telling(tell) as say:
        while (how := await asyncio.to_thread(look.ended, what)) is None:
            say(f"waiting for the end of {what}")
            await win.any_set(over)
    return how


@contextlib.contextmanager
def _telling(tell: Callable[[str], Awaitable[None]]) -> Iterator[Callable[[str], None]]:
    """Tells the chat the last text at once and then every minute, so that it does not give up."""
    text = ""
    task: asyncio.Task[None] | None = None

    def say(new: str) -> None:
        nonlocal text, task
        text = new
        task = task or asyncio.create_task(repeat())

    async def repeat() -> None:
        while True:
            await tell(text)
            await asyncio.sleep(TELL_S)

    try:
        yield say
    finally:
        if task:
            task.cancel()
