"""One command sent to one PC: its end, its timeout, a lost connection (command.py)."""

import asyncio

import asyncssh
import pytest
from fake_process import FakeProcess

from meshless_mcp import command, spare


def started(proc: FakeProcess, monkeypatch: pytest.MonkeyPatch, ahead: bool = True,
            new: FakeProcess | None = None, found_dead: bool = False) -> None:
    """`proc` is the PowerShell a call takes (started `ahead` or not); `new` the one started after.
    `found_dead`: its connection turns out to have ended when the PC is asked."""
    async def open_(_self) -> tuple[FakeProcess, bool]:
        return proc, ahead

    async def again(_self) -> FakeProcess:
        assert new is not None
        return new

    async def settled(_device: str) -> None:
        if found_dead:
            proc.close()
    monkeypatch.setattr(command, "settled", settled)
    monkeypatch.setattr(spare.Claim, "open", open_)
    monkeypatch.setattr(spare.Claim, "again", again)


def reply_from(proc: FakeProcess, monkeypatch: pytest.MonkeyPatch, timeout: float = 30) -> dict:
    started(proc, monkeypatch)
    return asyncio.run(command.ask("pc-1", "Get-Date", timeout))


@pytest.mark.parametrize("error", [asyncssh.ConnectionLost("Connection lost"),
                                   ConnectionResetError(10054, "reset by peer")])
def test_connection_lost_mid_command_returns_what_arrived(error, monkeypatch):
    reply = reply_from(FakeProcess(["step 1\n"], None, error), monkeypatch)
    assert reply["complete"] is False
    assert reply["exit_code"] is None
    assert "connection to pc-1 was lost" in reply["result"]
    assert "may or may not have finished" in reply["result"]
    assert reply["result"].endswith("step 1\n")


def test_channel_closed_without_exit_status_is_a_lost_connection(monkeypatch):
    reply = reply_from(FakeProcess(["half"], None), monkeypatch)
    assert reply["complete"] is False
    assert reply["result"].endswith("half")


def test_command_that_reports_its_end_is_complete(monkeypatch):
    reply = reply_from(FakeProcess(["done\n"], 3), monkeypatch)
    assert reply == {"complete": True, "result": "done\n", "exit_code": 3}


def test_the_command_gets_the_end_of_its_stdin(monkeypatch):
    proc = FakeProcess(["done\n"], 0)
    reply_from(proc, monkeypatch)
    assert proc.stdin.closed


def test_timeout_closes_the_channel_so_the_pc_stops_the_command(monkeypatch):
    proc = FakeProcess(["started\n"], None, forever=True)
    reply = reply_from(proc, monkeypatch, timeout=0.05)
    assert reply["complete"] is False
    assert reply["result"].startswith("Timed out after 0.05 s")
    assert proc.channel_closed


def test_a_cancelled_call_closes_the_channel_so_the_pc_stops_the_command(monkeypatch):
    proc = FakeProcess([], None, forever=True)
    started(proc, monkeypatch)

    async def cancel_while_running():
        call = asyncio.create_task(command.ask("pc-1", "Start-Sleep 600", 900))
        await asyncio.sleep(0.01)
        call.cancel()
        with pytest.raises(asyncio.CancelledError):
            await call

    asyncio.run(cancel_while_running())
    assert proc.channel_closed


def test_a_connection_that_died_during_the_wait_costs_the_command_nothing(monkeypatch):
    dead = FakeProcess(["never"], None)
    started(dead, monkeypatch, new=FakeProcess(["here\n"], 0), found_dead=True)
    claim, sent = command.Claim("pc-1"), []
    reply = asyncio.run(command.send(claim, "hostname", 30, on_sent=lambda: sent.append(claim.run)))
    assert reply == {"complete": True, "result": "here\n", "exit_code": 0}
    assert dead.stdin.written == [] and len(sent) == 1


def test_a_pc_that_does_not_answer_is_sent_nothing(monkeypatch):
    proc = FakeProcess(["never"], None)
    started(proc, monkeypatch)

    async def silent(_device: str) -> None:
        raise TimeoutError("it did not answer")
    monkeypatch.setattr(command, "settled", silent)
    claim = command.Claim("pc-1")
    reply = asyncio.run(command.send(claim, "hostname", 30))
    assert "it did not answer" in reply["result"]
    assert not claim.sent and proc.stdin.written == []  # so the line of the PC is free again


def moved() -> FakeProcess:
    return FakeProcess([], 1, errors=("MeshLess-moved\r\n",))


def test_one_started_ahead_for_a_session_no_longer_at_the_screen_gives_way_to_a_new_one(monkeypatch):
    first = moved()
    started(first, monkeypatch, new=FakeProcess(["here\n"], 0))
    claim, sent_to = command.Claim("pc-1", as_user=True), []
    reply = asyncio.run(command.send(claim, "whoami", 30, on_sent=lambda: sent_to.append(claim.run)))
    assert reply == {"complete": True, "result": "here\n", "exit_code": 0}
    assert first.channel_closed and len(sent_to) == 2


def test_a_new_one_whose_screen_changed_as_it_started_says_the_command_did_not_run(monkeypatch):
    started(moved(), monkeypatch, ahead=False)
    reply = asyncio.run(command.ask("pc-1", "whoami", 30, as_user=True))
    assert reply["complete"] is False and reply["result"].startswith("Not run")
