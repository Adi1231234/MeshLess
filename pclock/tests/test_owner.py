"""Who may wait while holding a PC, and whose hold or run it is."""

import asyncio

import pytest
import transcripts
from processes import joined, other, pc, rows, said

from pc_lock import Caller, Refused, agent, using
from pc_lock.use import take

pytestmark = pytest.mark.anyio


async def call(key: str, lock: str, caller: Caller) -> None:
    async with using("test", [pc(key)], lock, "a call", caller=caller) as turns, turns[key]:
        pass


async def test_a_call_that_would_wait_for_its_own_agents_hold_is_refused():
    main = transcripts.chat()
    what, agent_known = await take("test", [pc("a")], "timing", main.calls())
    assert agent_known
    with pytest.raises(Refused, match=f'you hold this PC yourself as {what}. Pass lock="{what}"'):
        await call("a", "alone", main.calls())
    await call("a", what, main.calls())
    await call("b", "alone", main.calls())  # free: nothing to wait for
    assert len(rows()) == 1


async def test_who_holds_a_pc_may_not_wait_for_another_one():
    main = transcripts.chat()
    what, _ = await take("test", [pc("a")], "timing", main.calls())
    with other("call", "b", "alone") as busy:
        assert await said(busy) == "in"
        with pytest.raises(Refused, match=f"Release {what} and take both in one hold"):
            await call("b", "shared", main.calls())
        assert len(rows()) == 2


async def test_two_agents_of_a_chat_wait_for_each_other():
    main = transcripts.chat()
    first, second = main.subagent("1"), main.subagent("2")
    await take("test", [pc("a")], "timing", first.calls())
    waits = asyncio.create_task(call("a", "shared", second.calls()))
    await joined(2)
    assert not waits.done()
    waits.cancel()
    await joined(1)


async def test_an_agent_that_cannot_be_found_is_told_that_the_hold_may_be_its_own(monkeypatch):
    monkeypatch.setattr(agent, "WRITTEN_S", 0.3)
    what, agent_known = await take("test", [pc("a")], "timing", Caller("toolu_unknown"))
    assert not agent_known
    for key in "ab":
        with other("call", "b", "alone") as busy:
            assert await said(busy) == "in"
            with pytest.raises(Refused, match=f"{what} was taken in your chat. If it is yours"):
                await call(key, "shared", Caller("toolu_unknown"))


async def test_a_hold_of_another_chat_is_refused(monkeypatch):
    what, _ = await take("test", [pc("a")], "timing", Caller())
    with other("idle") as chat:
        monkeypatch.setenv("CLAUDE_PID", str(chat.pid))
        with pytest.raises(Refused, match=f"{what} belongs to another chat"):
            await call("a", what, Caller())
