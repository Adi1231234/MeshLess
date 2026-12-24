"""A call that mcp cancels lets its work end in order (cancel.py)."""

import asyncio

import anyio
import pytest

from pc_lock import once

pytestmark = pytest.mark.anyio


async def test_cancelled_work_finishes_its_cleanup():
    cleaned = []

    async def work():
        try:
            await asyncio.Event().wait()
        finally:
            for _ in range(3):  # each await would be cancelled again inside an anyio scope
                await asyncio.sleep(0)
            cleaned.append(True)

    with anyio.move_on_after(0.01):
        await once(work())
    assert cleaned == [True]


async def test_work_that_is_not_cancelled_returns_or_raises():
    async def work(error=None):
        if error:
            raise error
        return "done"

    assert await once(work()) == "done"
    with pytest.raises(ValueError, match="no"):
        await once(work(ValueError("no")))
