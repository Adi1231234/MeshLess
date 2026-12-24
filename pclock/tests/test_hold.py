"""A hold: several PCs at once, what runs inside it, and what outlives it."""

import asyncio

import pytest
from processes import Call, joined, other, pc, rows, said

from pc_lock import Caller, Refused, ending, hold, using
from pc_lock.caller import chat_of

pytestmark = pytest.mark.anyio


async def test_a_hold_waits_for_all_its_pcs_at_once():
    busy = Call("b", "shared")
    await busy.begins()

    async def both() -> None:
        async with hold("test", [pc("a"), pc("b")], "both"):
            assert busy.task.done()

    holding = asyncio.create_task(both())
    await joined(3)
    with other("call", "a", "shared") as behind:  # a is free, but the hold came first
        await joined(4)
        assert [bool(row["began"]) for row in rows()] == [True, False, False, False]
        await busy.done()
        await holding
        assert await said(behind) == "in"


async def test_calls_run_inside_a_hold_on_its_pcs_and_not_after_it():
    async def call(key: str, lock: str) -> None:
        async with using("test", [pc(key)], lock, "inside") as turns, turns[key]:
            pass

    async with hold("test", [pc("a"), pc("b")], "both") as what:
        await call("a", what)
        await call("b", what)
        with pytest.raises(Refused, match=f"{what} is not on c"):
            await call("c", what)
    with pytest.raises(Refused, match=rf"{what} ended at \d\d:\d\d with release"):
        await call("a", what)
    with pytest.raises(Refused, match="there is no h999"):
        await call("a", "h999")


async def test_a_run_that_outlives_its_hold_keeps_the_place():
    async with hold("test", [pc("a")], "leaves something") as what:
        with other("call", "a", "shared") as behind:
            await joined(2)
            async with using("test", [pc("a", "ref")], what, "a command") as turns, turns["a"] as turn:
                turn.over(left=["setup.exe (12)"])
            run = f"r{rows()[1]['id']}"
            assert turn.note()["running"].startswith(f"Still running as {run}: setup.exe (12).")
            ending.release(what, chat_of(Caller()))
            assert [(row["kind"], bool(row["began"])) for row in rows()] == [("run", True), ("call", False)]
            async with using("test", [pc("a")], run, "in the run, before the one that waits") as turns, turns["a"]:
                pass
            ending.finish(int(run[1:]), 0, "")
            assert await said(behind) == "in"


async def test_a_killed_script_gives_its_hold_back():
    with other("hold", "a", "b") as script:
        what = await said(script)
        mine = Call("b", "shared")
        await joined(3)
        script.kill()
        await mine.begins()
        await mine.done()
    with pytest.raises(Refused, match=f"{what} ended at .* when its chat closed"):
        async with using("test", [pc("a")], what, "too late"):
            pass
