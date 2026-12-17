import asyncio

import asyncssh
import pytest

from meshless_mcp import run as run_module
from meshless_mcp import spare


class FakeStream:
    """Hands out `chunks`, then ends the way the channel ended: with `error`, or at EOF."""

    def __init__(self, chunks: list[str], error: Exception | None = None):
        self._chunks = list(chunks)
        self._error = error

    async def read(self, _size: int) -> str:
        if self._chunks:
            return self._chunks.pop(0)
        if self._error:
            raise self._error
        return ""


class FakeStdin:
    def __init__(self):
        self.closed = False

    def write(self, _data: str) -> None:
        pass

    def write_eof(self) -> None:
        self.closed = True


class FakeProcess:
    """A command that ends at once, or with `forever` never ends until its channel is closed."""

    def __init__(self, chunks: list[str], exit_status: int | None, error: Exception | None = None,
                 forever: bool = False, errors: tuple[str, ...] = ()):
        self.stdin = FakeStdin()
        self.stdout = FakeStream(chunks, error)
        self.stderr = FakeStream(list(errors), error)
        self.exit_status = exit_status
        self.channel_closed = False
        self._forever = forever

    async def wait_closed(self) -> None:
        if self._forever:
            await asyncio.Event().wait()

    def close(self) -> None:
        self.channel_closed = True


def started(proc: FakeProcess, monkeypatch: pytest.MonkeyPatch, ahead: bool = True,
            new: FakeProcess | None = None) -> None:
    """`proc` is the PowerShell a call takes (started `ahead` or not); `new` the one started after."""
    async def take(_device: str, _as_user: bool, _show: bool = False) -> tuple[FakeProcess, bool]:
        return proc, ahead

    async def fresh(_device: str, _as_user: bool, _show: bool = False) -> FakeProcess:
        assert new is not None
        return new
    monkeypatch.setattr(spare, "take", take)
    monkeypatch.setattr(spare, "fresh", fresh)


def reply_from(proc: FakeProcess, monkeypatch: pytest.MonkeyPatch, timeout: float = 30) -> dict:
    started(proc, monkeypatch)
    return asyncio.run(run_module.run("pc-1", "Get-Date", timeout))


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
        call = asyncio.create_task(run_module.run("pc-1", "Start-Sleep 600", 900))
        await asyncio.sleep(0.01)
        call.cancel()
        with pytest.raises(asyncio.CancelledError):
            await call

    asyncio.run(cancel_while_running())
    assert proc.channel_closed


def moved() -> FakeProcess:
    return FakeProcess([], 1, errors=("MeshLess-moved\r\n",))


def test_one_started_ahead_for_a_session_no_longer_at_the_screen_gives_way_to_a_new_one(monkeypatch):
    first = moved()
    started(first, monkeypatch, new=FakeProcess(["here\n"], 0))
    reply = asyncio.run(run_module.run("pc-1", "whoami", 30, as_user=True))
    assert reply == {"complete": True, "result": "here\n", "exit_code": 0}
    assert first.channel_closed


def test_a_new_one_whose_screen_changed_as_it_started_says_the_command_did_not_run(monkeypatch):
    started(moved(), monkeypatch, ahead=False)
    reply = asyncio.run(run_module.run("pc-1", "whoami", 30, as_user=True))
    assert reply["complete"] is False and reply["result"].startswith("Not run")


def test_show_asks_for_the_user_and_a_window():
    assert spare._env(as_user=False, show=False) == {}
    assert spare._env(as_user=True, show=False) == {"MESHLESS_AS": "user"}
    assert spare._env(as_user=True, show=True) == {"MESHLESS_AS": "user", "MESHLESS_SHOW": "1"}
