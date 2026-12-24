"""A server's life, or a script's, with its runs followed beside it (follow.py)."""

import asyncio
import sys

import pytest
from servers import leaves

from pc_lock import followed

pytestmark = pytest.mark.anyio


async def test_the_work_returns_and_the_following_ends_with_it():
    asked, ended = asyncio.Event(), []

    class Runs:
        async def wait(self, ref):
            asked.set()
            try:
                await asyncio.Event().wait()
            finally:
                ended.append(ref)

    await leaves("a")
    assert await asyncio.wait_for(followed("test", Runs(), asked.wait()), 10) is True
    assert ended == ["a"]


async def test_a_following_that_fails_ends_the_work(monkeypatch):
    async def broken(_system, _runs):
        await asyncio.sleep(0)
        raise RuntimeError("the file of the line is broken")

    # The package's `follow` is the function, not the module.
    monkeypatch.setattr(sys.modules["pc_lock.follow"], "follow", broken)
    stopped = []

    async def work():
        try:
            await asyncio.Event().wait()
        finally:
            stopped.append(True)

    with pytest.raises(RuntimeError, match="the file of the line is broken"):
        await asyncio.wait_for(followed("test", None, work()), 10)
    assert stopped == [True]
