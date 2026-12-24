"""One thing done on each of several devices (several.py)."""

import asyncio

import anyio
import pytest
from processes import pc, rows

from pc_lock import Refused, each

pytestmark = pytest.mark.anyio


async def reachable(devices):
    return {device: OSError("it is offline") if device == "off" else pc(device[0]) for device in devices}


async def test_each_device_has_its_own_answer_whatever_happens_on_another():
    async def one(device, turn):
        if device == "bad":
            raise ValueError("a reply nobody expected")
        turn.over(["setup.exe (12)"])
        return f"done on {device}"

    ended = await each("test", reachable, ["a", "bad", "off"], "alone", "it", one, ref=lambda device: f"run {device}")
    value, note = ended["a"]
    assert value == "done on a"
    assert note["beside"] == [] and "setup.exe (12)" in note["running"]
    assert isinstance(ended["bad"], ValueError)
    assert str(ended["off"]) == "it is offline"
    assert sorted(row["ref"] for row in rows()) == ["run a", "run bad"]


async def test_two_ids_of_one_pc_are_refused():
    async def one(_device, _turn):
        raise AssertionError("it ran")

    with pytest.raises(RuntimeError, match="same Windows installation"):
        await each("test", reachable, ["a1", "a2"], "shared", "it", one)
    assert rows() == []


async def test_a_call_without_lock_is_refused_before_any_device_is_looked_for():
    async def none(_devices):
        raise AssertionError("it was looked for")

    with pytest.raises(Refused, match="Every call now says"):
        await each("test", none, ["a"], "", "it", None)


async def test_a_cancelled_call_lets_each_device_clean_up():
    began, cleaned = asyncio.Semaphore(0), []

    async def one(device, turn):
        began.release()
        try:
            await asyncio.Event().wait()
        finally:
            await asyncio.sleep(0.01)
            turn.over()
            cleaned.append(device)

    async with anyio.create_task_group() as calls:  # mcp cancels a call through such a scope
        calls.start_soon(each, "test", reachable, ["a", "b"], "alone", "it", one)
        for _ in range(2):
            await began.acquire()
        calls.cancel_scope.cancel()
    assert sorted(cleaned) == ["a", "b"]
    assert rows() == []
