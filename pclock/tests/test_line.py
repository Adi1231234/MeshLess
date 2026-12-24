"""Who gets a PC when."""

import asyncio

import pytest
from processes import Call, joined, other, rows, said

from pc_lock import Refused, check

pytestmark = pytest.mark.anyio


def begun() -> list[bool]:
    return [bool(row["began"]) for row in rows()]


async def test_shared_calls_run_together_and_say_so():
    one, two = Call("a", "shared"), Call("a", "shared")
    await asyncio.gather(one.begins(), two.begins())
    assert await one.done() == {"beside": ["a shared call"], "running": None}
    assert (await two.done())["beside"] == ["a shared call"]
    assert rows() == []


async def test_a_shared_call_does_not_pass_a_waiting_alone_one():
    first = Call("a", "shared")
    await first.begins()
    alone = Call("a", "alone")
    await joined(2)
    last = Call("a", "shared")
    await joined(3)
    assert begun() == [True, False, False]
    await first.done()
    await alone.begins()
    assert begun() == [True, False]
    await alone.done()
    await last.begins()
    await last.done()


async def test_two_pcs_with_one_name_do_not_block_each_other():
    one, two = Call("key-1", "alone", "till"), Call("key-2", "alone", "till")
    await asyncio.gather(one.begins(), two.begins())
    await asyncio.gather(one.done(), two.done())


async def test_a_cancelled_waiter_leaves_the_line():
    first = Call("a", "alone")
    await first.begins()
    second = Call("a", "alone")
    await joined(2)
    third = Call("a", "alone")
    await joined(3)
    second.task.cancel()
    await joined(2)
    await first.done()
    await third.begins()
    await third.done()


async def test_the_next_one_goes_on_when_owner_and_first_waiter_are_killed():
    with other("call", "a", "alone") as owner:
        assert await said(owner) == "in"
        with other("call", "a", "alone") as first:
            await joined(2)
            mine = Call("a", "shared")
            await joined(3)
            first.kill()
            first.wait()
            owner.kill()
            await mine.begins()
            await mine.done()


async def test_the_second_waiter_goes_on_when_the_first_is_killed_later():
    holder = Call("a", "alone")
    await holder.begins()
    with other("call", "a", "alone") as first:
        await joined(2)
        mine = Call("a", "alone")
        await joined(3)
        await holder.done()  # the turn passes to `first`
        assert await said(first) == "in"
        first.kill()
        await mine.begins()
        await mine.done()


@pytest.mark.parametrize("lock", ["", "exclusive", "h", "h1; drop table line", "r-1", "h1\n"])
def test_a_wrong_lock_is_refused_and_says_how_to_ask(lock):
    with pytest.raises(Refused, match='lock="shared" if'):
        check(lock)


def test_a_tool_can_ask_for_the_pc_alone():
    check("h1", alone=True)
    with pytest.raises(Refused, match="always needs the PC to itself"):
        check("shared", alone=True)
