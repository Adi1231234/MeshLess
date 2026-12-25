"""What a PC is asked about a command sent to it, and what each of its answers means (left.py)."""

import asyncio

import pytest

from meshless_mcp import left
from meshless_mcp.control import Refused
from meshless_mcp.spare import Claim

UNSURE, UNKNOWN, OLD = Refused("wait", 2), Refused("no record", 3), Refused("no such method", -32601)
OVER = {"over": True, "exit": 0, "programs": []}
GOES_ON = {"over": False, "programs": [{"pid": 12, "name": "node.exe"}]}
NOTHING = "nothing"  # the PC does not answer


@pytest.fixture
def pc(monkeypatch):
    """Gives the answers of `waits` and `nows`, one after another; `asked` has each question's run and kind."""
    class PC:
        waits, nows, asked, cancelled = [], [], [], 0

        async def ask(self, _device, method, params):
            assert method == "run.wait"
            self.asked.append((params["id"], "now" in params))
            answer = (self.nows if params.get("now") else self.waits).pop(0)
            if answer is NOTHING:
                try:
                    await asyncio.Event().wait()
                finally:
                    self.cancelled += 1
            if isinstance(answer, Exception):
                raise answer
            return answer

    fake = PC()
    fake.asked = []
    monkeypatch.setattr(left.control, "ask", fake.ask)
    monkeypatch.setattr(left, "SOON_SECONDS", 0.2)
    return fake


def _left(pc, waits, nows=(), ended=True):
    pc.waits, pc.nows = list(waits), list(nows)

    async def call():
        what = left.Left(Claim("pc-1"))
        what.ask()
        await asyncio.sleep(0.01)  # the command runs
        assert [now for _, now in pc.asked] == [False]
        try:
            return await what.programs(ended)
        finally:
            what.end()
            await asyncio.sleep(0)
    return asyncio.run(call())


def test_a_pc_that_said_so_at_the_commands_end_is_not_waited_for_again(pc):
    assert _left(pc, [OVER], [NOTHING]) == []


@pytest.mark.parametrize(("answer", "programs"), [
    (OVER, []), (GOES_ON, ["node.exe (12)"]), (OLD, []), (UNSURE, None), (UNKNOWN, None),
    (ConnectionError("gone"), None), ({"over": False, "programs": []}, None)])
@pytest.mark.parametrize("wait", [NOTHING, ConnectionError("gone")])
def test_what_a_command_left_running(pc, wait, answer, programs):
    assert _left(pc, [wait], [answer]) == programs


def test_a_command_that_was_stopped_is_waited_for_until_its_programs_are_gone(pc):
    assert _left(pc, [OVER], ended=False) == []
    assert len(pc.asked) == 1


def test_a_stopped_command_is_asked_about_again_when_the_question_was_lost(pc):
    assert _left(pc, [ConnectionError("gone"), OVER], ended=False) == []


@pytest.mark.parametrize("ended", [True, False])
def test_a_pc_that_says_nothing_does_not_hold_up_the_call(pc, ended):
    assert _left(pc, [NOTHING], [NOTHING], ended) is None
    assert pc.cancelled == len(pc.asked)


def test_the_run_in_the_place_of_the_first_is_the_one_asked_about(pc):
    pc.waits = [NOTHING, OVER]

    async def call():
        claim = Claim("pc-1")
        what = left.Left(claim)
        what.ask()
        await asyncio.sleep(0)
        claim.run = "second"
        what.ask()
        return await what.programs(ended=False)
    assert asyncio.run(call()) == []
    assert pc.asked[-1] == ("second", False) and pc.cancelled == 1
