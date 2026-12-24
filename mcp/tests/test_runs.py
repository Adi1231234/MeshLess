"""What is asked of a PC about a run there, and what each of its answers means (runs.py)."""

import asyncio

import httpx2
import pytest

from meshless_mcp import runs
from meshless_mcp.control import Refused
from meshless_mcp.spare import Claim

UNSURE, UNKNOWN, OLD = Refused("wait", 2), Refused("no record", 3), Refused("no such method", -32601)
OVER = {"over": True, "exit": 0, "programs": [], "log": None, "tail": "bye\r\nMeshLess-exit 0\r\n"}
GOES_ON = {"over": False, "programs": [{"pid": 12, "name": "node.exe"}]}


@pytest.fixture
def asked(monkeypatch):
    """The answers to give, by run id, one after another; every question goes into `asked["all"]`."""
    script = {"all": []}

    async def ask(_device, method, params):
        script["all"].append((method, params))
        answer = script[params["id"]].pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(runs.control, "ask", ask)
    return script


def _left(asked, answer, ended=True):
    claim = Claim("pc-1")
    asked[claim.run] = [answer]
    return asyncio.run(runs.left(claim, ended))


@pytest.mark.parametrize(("answer", "left"), [
    (OVER, []), (GOES_ON, ["node.exe (12)"]), (OLD, []), (UNSURE, None), (UNKNOWN, None),
    (ConnectionError("gone"), None), ({"over": False, "programs": []}, None)])
def test_what_a_command_left_running(asked, answer, left):
    assert _left(asked, answer) == left


def test_a_command_that_was_stopped_is_waited_for_until_its_programs_are_gone(asked):
    _left(asked, OVER, ended=False)
    _left(asked, OVER)
    assert ["now" in params for _, params in asked["all"]] == [False, True]


def test_a_pc_that_says_nothing_does_not_hold_up_the_call(monkeypatch):
    async def ask(*_):
        await asyncio.Event().wait()
    monkeypatch.setattr(runs.control, "ask", ask)
    monkeypatch.setattr(runs, "SOON_SECONDS", 0.05)
    assert asyncio.run(runs.left(Claim("pc-1"), ended=True)) is None


@pytest.mark.parametrize(("answer", "supported"), [(UNKNOWN, True), (UNSURE, True), (OVER, True), (OLD, False)])
def test_whether_the_pipe_on_the_pc_knows_runs(asked, answer, supported):
    claim = Claim("pc-1")
    asked[claim.run] = [answer]
    assert asyncio.run(runs.supported(claim)) is supported


def test_a_run_is_over_when_it_and_the_one_in_its_place_are(asked):
    asked |= {"r": [UNKNOWN], "r-b": [OVER | {"exit": 0xC000013A}]}
    assert asyncio.run(runs.Runs().wait("pc-1 r")) == (-1073741510, "bye\r\n")
    assert [params["id"] for _, params in asked["all"]] == ["r", "r-b"]


def test_a_run_the_pc_does_not_know_is_over(asked):
    asked |= {"r": [UNKNOWN], "r-b": [OLD]}
    assert asyncio.run(runs.Runs().wait("pc-1 r")) == (None, "The PC has no record of it.")


def test_stopping_stops_both(asked):
    asked |= {"r": [OVER], "r-b": [UNKNOWN]}
    asyncio.run(runs.Runs().stop("pc-1 r"))
    assert [method for method, _ in asked["all"]] == ["run.stop"] * 2


def test_a_pc_out_of_reach_is_asked_again_once_the_hub_says_it_is_back(asked, monkeypatch):
    asked |= {"r": [ConnectionError("gone"), UNSURE, ConnectionError("gone"), OVER], "r-b": [UNKNOWN]}
    seen = []
    hub_says = ["t1", httpx2.ConnectError("the hub is away too"), None]

    async def connected(_device, after, _wait):
        seen.append(after)
        if isinstance(answer := hub_says.pop(0), Exception):
            raise answer
        return answer

    monkeypatch.setattr(runs.hub, "connected", connected)
    monkeypatch.setattr(runs, "HUB_AGAIN_SECONDS", 0)
    assert asyncio.run(runs.Runs().wait("pc-1 r")) == (0, "bye\r\n")
    assert seen == [runs.LONG_AGO, "t1", "t1"]
