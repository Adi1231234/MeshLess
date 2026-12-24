"""What several tests share, and the other processes they need: python processes.py <what> ..."""

import asyncio
import json
import os
import random
import subprocess
import sys
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager

from mcp.client import Client

from pc_lock import Target, Turn, follow, hold, look, using
from pc_lock.store import opened

PATIENCE_S = 60  # the computer may be busy; no test measures how long something took


@contextmanager
def other(*args: str) -> Iterator[subprocess.Popen]:
    """Another process. It says a line once it has what it asked for."""
    process = subprocess.Popen(
        [sys.executable, __file__, *args], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True
    )
    try:
        yield process
    finally:
        process.kill()
        process.communicate()


async def said(process: subprocess.Popen) -> str:
    async with asyncio.timeout(PATIENCE_S):
        return (await asyncio.to_thread(process.stdout.readline)).strip()


def rows() -> list:
    return [row for line in look.lines().values() for row in line]


async def until(true: Callable[[], bool]) -> None:
    async with asyncio.timeout(PATIENCE_S):
        while not true():  # noqa: ASYNC110 - the line has no event for a test
            await asyncio.sleep(0.02)


async def joined(count: int) -> None:
    await until(lambda: len(rows()) == count)


def pc(key: str, ref: str | None = None, name: str = "") -> Target:
    return Target(pc=key, name=name or key, ref=ref)


class Call:
    """A call in a task of its own, that lasts until the test ends it."""

    def __init__(self, key: str, lock: str, name: str = "", ref: str | None = None) -> None:
        self.target, self.lock = pc(key, ref, name), lock
        self.inside, self.end = asyncio.Event(), asyncio.Event()
        self.turn: Turn | None = None
        self.task = asyncio.create_task(self._run())

    async def _run(self) -> None:
        async with using("test", [self.target], self.lock, f"a {self.lock} call") as turns:
            self.turn = turns[self.target.pc]
            async with self.turn:
                self.inside.set()
                await self.end.wait()
                self.turn.over()

    async def begins(self) -> None:
        async with asyncio.timeout(PATIENCE_S):
            await self.inside.wait()

    async def done(self) -> dict:
        self.end.set()
        await self.task
        return self.turn.note()


async def _call(key: str, lock: str, ref: str | None = None) -> None:
    async with using("test", [pc(key, ref)], lock, "a call of another process") as turns, turns[key]:
        print("in", flush=True)
        await asyncio.sleep(3600)


async def _hold(*keys: str) -> None:
    async with hold("test", [pc(key) for key in keys], "a script's hold") as what:
        print(what, flush=True)
        await asyncio.sleep(3600)


class _NeverOver:
    async def wait(self, ref: str) -> tuple[int | None, str]:
        print(ref, flush=True)
        await asyncio.sleep(3600)

    async def stop(self, ref: str) -> None: ...


async def _follow() -> None:
    await follow("test", _NeverOver())


async def _many(rounds: str, threads: str) -> None:
    """Calls of several threads, each with an event loop of its own. Prints when each had each PC."""
    await asyncio.gather(*(asyncio.to_thread(asyncio.run, _calls(int(rounds))) for _ in range(int(threads))))


async def _calls(rounds: int) -> None:
    for _ in range(rounds):
        lock = random.choice(["shared", "alone"])
        async with using("test", [pc("0"), pc("1")], lock, "one of many") as turns:
            await asyncio.gather(*(_note(key, turn, lock) for key, turn in turns.items()))


async def _note(key: str, turn: Turn, lock: str) -> None:
    async with turn:
        began = time.perf_counter_ns()
        await asyncio.sleep(random.random() * 0.01)
        ended = time.perf_counter_ns()
    sys.stdout.write(f"{key} {turn._row} {lock == 'alone':d} {began} {ended}\n")
    sys.stdout.flush()


async def _half() -> None:
    """Stops where a power cut would: part of a transaction is in the file, as its pages did not fit in memory."""
    with opened(write=True) as db:
        db.execute("pragma cache_size=1")
        db.execute("update names set name = 'new ' || name")
        print("half", flush=True)
        await asyncio.sleep(3600)


async def _client(url: str) -> None:
    """A chat that takes a hold, under the tool use id it is given."""
    async with Client(url) as client:
        print(os.getpid(), flush=True)
        meta = {"claudecode/toolUseId": sys.stdin.readline().strip()}
        taken = await client.call_tool("hold", {"devices": ["a"], "why": "timing"}, meta=meta)
        print(json.dumps(taken.structured_content), flush=True)
        await asyncio.sleep(3600)


async def _idle() -> None:
    await asyncio.sleep(3600)


if __name__ == "__main__":
    what = {
        "call": _call,
        "hold": _hold,
        "follow": _follow,
        "many": _many,
        "half": _half,
        "client": _client,
        "idle": _idle,
    }
    asyncio.run(what[sys.argv[1]](*sys.argv[2:]))
