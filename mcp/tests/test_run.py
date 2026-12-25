"""A command and its turn on the PC (run.py, background.py, turns.py): what the line is told of it."""

import asyncio

import pytest
from pc_lock import Refused, Target

from meshless_mcp import background, run, runs, turns
from meshless_mcp.command import failed

DONE = {"complete": True, "result": "hi", "exit_code": 0}


class FakePC:
    """Answers `reply` to every command, and `left` when asked what one left running. It is asked in
    the place of left.py: `asking` is whether a question is open."""

    def __init__(self):
        self.reply, self.left, self.knows_runs = DONE, [], True
        self.sent, self.asking, self.prepared = [], False, False

    def prepare(self):
        self.prepared = True

    async def send(self, claim, command, timeout, on_sent=lambda: None):
        assert self.prepared or claim._detach  # else a first call connects twice in a row
        claim.sent = True
        on_sent()
        self.sent.append((command, timeout, claim._detach))
        return self.reply

    def ask(self):
        self.asking = True

    async def programs(self, ended):
        assert self.asking and ended == self.reply["complete"]
        return self.left

    def end(self):
        self.asking = False

    async def supported(self, _claim):
        return self.knows_runs


@pytest.fixture
def pc(monkeypatch):
    fake = FakePC()
    monkeypatch.setattr(run, "send", fake.send)
    monkeypatch.setattr(background, "send", fake.send)
    monkeypatch.setattr(run, "Left", lambda _claim: fake)
    monkeypatch.setattr(runs, "supported", fake.supported)
    return fake


def _run(**how) -> dict:
    return asyncio.run(run.run("pc-1", "ping.exe secret", 5, **how))


def test_a_script_that_does_not_say_lock_runs_nothing(line, pc):
    with pytest.raises(TypeError, match="lock"):
        _run()
    with pytest.raises(Refused, match='lock="shared"'):
        _run(lock="")
    assert line.asked == [] and pc.sent == []


@pytest.mark.usefixtures("pc")
def test_a_command_ended_with_all_its_programs_is_over(line):
    assert _run(lock="shared") == {**DONE, "beside": ["run_command on pc-1"], "running": None}
    assert line.asked == [("shared", "run_command: ping.exe", None)]  # no more of it: it may hold a secret
    assert line.turns["pc-1"].left == []
    device, ref = line.turns["pc-1"].target.ref.split()
    assert device == "pc-1" and ref


def test_what_a_command_left_running_is_told_to_the_line(line, pc):
    pc.left = ["node.exe (12)"]
    _run(lock="alone")
    assert not pc.asking
    assert line.turns["pc-1"].left == ["node.exe (12)"]


def test_a_command_of_which_the_pc_says_nothing_is_not_called_over(line, pc):
    pc.reply, pc.left = failed("The connection to pc-1 was lost"), None
    _run(lock="alone")
    assert line.turns["pc-1"].left is None


@pytest.mark.usefixtures("pc")
def test_a_command_cancelled_before_it_was_sent_is_over(line, monkeypatch):
    async def send(*_, **__):
        raise asyncio.CancelledError
    monkeypatch.setattr(run, "send", send)
    with pytest.raises(asyncio.CancelledError):
        _run(lock="alone")
    assert line.turns["pc-1"].left == []


def test_one_in_the_background_goes_on_with_its_log(line, pc):
    pc.reply = {**DONE, "result": "C:\\logs\\r.log\r\n"}
    assert _run(lock="shared", background="with_me")["result"] == r"Started. Its log on the PC: C:\logs\r.log"
    assert line.asked[0][2] == "with_me" and pc.sent[0][1:] == (background.START_SECONDS, True)
    assert line.turns["pc-1"].log == r"C:\logs\r.log" and line.turns["pc-1"].left is None


def test_one_in_the_background_that_could_not_start_is_over(line, pc):
    pc.reply = {"complete": True, "result": "MeshLess: no log", "exit_code": 127}
    assert _run(lock="shared", background="until_done")["exit_code"] == 127
    assert line.turns["pc-1"].log is None and line.turns["pc-1"].left == []


def test_an_old_pipe_is_sent_no_command_for_the_background(line, pc):
    pc.knows_runs = False
    assert "Not run: the MeshLess version on this PC" in _run(lock="shared", background="until_done")["result"]
    assert pc.sent == [] and line.turns["pc-1"].left == []


def test_only_what_a_command_leaves_goes_on_with_detach_false(line, pc):
    pc.left = ["update.exe (7)"]
    assert _run(lock="alone", background="until_done", detach=False)["complete"]
    assert pc.sent[0][1:] == (5, False) and line.asked[0][2] == "until_done"
    assert line.turns["pc-1"].left == ["update.exe (7)"]


@pytest.mark.usefixtures("pc")
def test_a_pc_out_of_reach_does_not_lose_the_others(line):
    line.away["pc-2"] = ConnectionError("could not reach pc-2: it is offline")
    replies = asyncio.run(run.run_many(["pc-1", "pc-2"], "1", 5, lock="shared"))
    assert replies["pc-1"]["complete"]
    assert replies["pc-2"] == {**failed("could not reach pc-2: it is offline"), "beside": [], "running": None}


def test_two_ids_of_one_installation_are_refused(line, pc, monkeypatch):
    async def same(devices):
        return {device: Target("machine", device) for device in devices}
    monkeypatch.setattr(turns, "reachable", same)
    with pytest.raises(RuntimeError, match="same Windows installation"):
        asyncio.run(run.run_many(["pc-1", "pc-2"], "1", 5, lock="shared"))
    assert pc.sent == [] and line.asked == []
