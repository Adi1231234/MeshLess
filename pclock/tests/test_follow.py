"""What a server does for its runs, and for an agent whose turn ended."""

import asyncio
import os

import pytest
import transcripts
from processes import joined, other, pc, rows, said, until
from servers import leaves, server

from pc_lock import Caller, look
from pc_lock.use import take

pytestmark = pytest.mark.anyio


async def test_a_run_frees_its_pc_when_the_pc_says_it_is_over():
    async with server() as pcs:
        run = await leaves("a")
        with other("call", "a", "alone") as behind:
            await joined(2)
            pcs.over["a"].set()
            assert await said(behind) == "in"
        assert tuple(look.ended(run))[:5] == (run, "a", "by itself", 3, "the log of a")
        assert pcs.stopped == []


async def test_a_turns_end_ends_its_holds_and_not_its_runs():
    main = transcripts.chat()
    other_agent = main.subagent("1")
    async with server() as pcs:
        mine, _ = await take("test", [pc("a"), pc("b")], "mine", main.calls())
        others, _ = await take("test", [pc("c")], "another agent's", other_agent.calls())
        await leaves("d", caller=main.calls())
        main.ends_its_turn()
        await joined(2)
        assert look.ended(mine)["how"] == "when your turn ended"
        assert look.ended(others) is None
        # A hold of the next turn is not ended by the turn before.
        again, _ = await take("test", [pc("a")], "again", main.calls())
        other_agent.ends_its_turn()
        await until(lambda: look.ended(others) is not None)
        assert look.ended(again) is None
        main.ends_its_turn()
        await until(lambda: look.ended(again) is not None)
        assert pcs.stopped == []


async def test_a_stopped_agents_runs_are_stopped_except_until_done():
    main = transcripts.chat()
    async with server() as pcs:
        with_me = await leaves("a", "with_me", main.calls())
        left = await leaves("b", None, main.calls())
        await leaves("c", "until_done", main.calls())
        await leaves("e", "with_me", main.subagent("1").calls())
        main.is_stopped()
        await joined(2)
        assert sorted(pcs.stopped) == ["a", "b"]
        assert {look.ended(run)["how"] for run in (with_me, left)} == {"because it was stopped"}


@pytest.mark.parametrize("readable", [True, False])
async def test_a_closed_chat_ends_what_it_has(readable, monkeypatch):
    """Also when Claude Code's files tell nothing."""
    with other("idle") as chat:
        monkeypatch.setenv("CLAUDE_PID", str(chat.pid))
        main = transcripts.chat(chat.pid) if readable else None
        async with server() as pcs:
            _, agent_known = await take("test", [pc("a")], "mine", main.calls() if main else Caller())
            assert agent_known == readable
            await leaves("b", "with_me", main and main.calls())
            await leaves("c", "until_done", main and main.calls())
            chat.kill()
            await joined(1)
            assert pcs.stopped == ["b"]


async def test_a_transcript_that_goes_away_leaves_the_chats_process(monkeypatch):
    with other("idle") as chat:
        monkeypatch.setenv("CLAUDE_PID", str(chat.pid))
        main = transcripts.chat(chat.pid)
        await take("test", [pc("a")], "mine", main.calls())
        main.transcript.unlink()
        async with server():
            await asyncio.sleep(1)
            assert len(rows()) == 1
            chat.kill()
            await joined(0)


async def test_a_new_server_takes_up_the_calls_of_a_killed_one(monkeypatch):
    monkeypatch.setenv("CLAUDE_PID", str(os.getpid()))  # their chat lives on, so the run is not stopped
    with other("call", "a", "alone", "a") as before, other("call", "b", "alone") as without_ref:
        assert await said(before) == await said(without_ref) == "in"
    async with server() as pcs:
        # The killed ones may still be dying. Nothing can be left of the call without a ref.
        await until(lambda: [row["kind"] for row in rows()] == ["run"])
        pcs.over["a"].set()
        await joined(0)
        assert pcs.stopped == []


async def test_what_a_killed_server_followed_is_taken_up_by_the_one_beside_it():
    await leaves("a")
    with other("follow") as first:
        assert await said(first) == "a"
        async with server() as pcs:
            await leaves("b")
            assert await said(first) == "b"  # one of them has all the work
            first.kill()
            await until(lambda: sorted(pcs.asked) == ["a", "b"])


async def test_a_pc_that_could_not_be_asked_is_asked_again_when_someone_waits():
    async with server() as pcs:
        pcs.unreachable = True
        await leaves("a")
        await until(lambda: "a" in pcs.asked)  # maybe twice: its own signal can come after the first look
        pcs.unreachable = False
        pcs.over["a"].set()
        with other("call", "a", "alone") as behind:
            assert await said(behind) == "in"
