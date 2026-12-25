"""The first call to a PC connects over SSH and to `control` at once: what becomes of each (run.py)."""

import asyncio

import pytest
from fake_first import FirstPC

from meshless_mcp import hub, pcs, run, turns

pytestmark = pytest.mark.usefixtures("line")
BOTH = ["control", "ssh"]


@pytest.fixture
def pc(monkeypatch) -> FirstPC:
    return FirstPC(monkeypatch)


def _call():
    return run.run("pc-1", "hostname", 5, lock="shared")


async def _cancelled_while_both_open(pc: FirstPC) -> None:
    call = asyncio.create_task(_call())
    await pc.both_begun.wait()
    call.cancel()
    with pytest.raises(asyncio.CancelledError):
        await call


def test_both_are_opened_once(pc, line):
    assert pc.during(_call)["result"] == "hi"
    assert sorted(pc.begun) == BOTH and line.turns["pc-1"].left == []


def test_two_first_calls_at_once_share_both(pc):
    async def two():
        return await asyncio.gather(_call(), _call())
    assert [reply["result"] for reply in pc.during(two)] == ["hi", "hi"]
    assert sorted(pc.begun) == BOTH and len(pc.ssh) == 1


def test_without_control_the_command_answers_but_is_not_called_over(pc, line):
    pc.fails = {"control"}
    reply = pc.during(_call)
    assert (reply["complete"], reply["result"]) == (True, "hi")
    assert line.turns["pc-1"].left is None


@pytest.mark.parametrize("fails, hangs", [({"ssh"}, set()), (set(BOTH), set()), ({"ssh"}, {"control"})])
def test_without_ssh_the_call_fails_at_once_whatever_control_does(pc, line, fails, hangs):
    pc.fails, pc.hangs = fails, hangs
    reply = pc.during(lambda: asyncio.wait_for(_call(), 2))
    assert (reply["complete"], reply["result"]) == (False, "could not reach pc-1: no direct path")
    assert line.turns["pc-1"].left == []  # it never ran


def test_a_call_cancelled_while_both_open_leaves_nothing_behind(pc, line):
    pc.hangs = set(BOTH)
    pc.during(lambda: _cancelled_while_both_open(pc))
    assert sorted(pc.cancelled) == BOTH and line.turns["pc-1"].left == []


def test_the_next_call_uses_what_a_cancelled_one_began(pc):
    async def again():
        await _cancelled_while_both_open(pc)
        return await _call()
    assert pc.during(again)["result"] == "hi"
    assert sorted(pc.begun) == BOTH


def test_a_pc_that_is_offline_fails_before_anything_is_opened(pc, monkeypatch):
    async def devices():
        return [{"id": "pc-1", "online": False}]
    monkeypatch.setattr(hub, "devices", devices)
    monkeypatch.setattr(turns, "reachable", pcs.reachable)
    assert pc.during(_call)["result"] == "could not reach pc-1: it is offline"
    assert pc.begun == []


@pytest.mark.parametrize("answer, left", [
    ({"error": {"code": -32601, "message": "no such method"}}, []),  # a pipe before runs
    (None, None)])  # one without the channel
def test_an_old_pipe_still_runs_commands(pc, line, answer, left):
    pc.answer = answer
    assert pc.during(_call)["result"] == "hi"
    assert line.turns["pc-1"].left == left
