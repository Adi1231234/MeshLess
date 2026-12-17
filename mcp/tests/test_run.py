import asyncio

import asyncssh
import pytest

from meshless_mcp import run as run_module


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
                 forever: bool = False):
        self.stdin = FakeStdin()
        self.stdout = FakeStream(chunks, error)
        self.stderr = FakeStream([], error)
        self.exit_status = exit_status
        self.channel_closed = False
        self._forever = forever

    async def wait_closed(self) -> None:
        if self._forever:
            await asyncio.Event().wait()

    def close(self) -> None:
        self.channel_closed = True


def started(proc: FakeProcess, monkeypatch: pytest.MonkeyPatch) -> None:
    async def start(_device: str, _as_user: bool, _show: bool = False) -> FakeProcess:
        return proc
    monkeypatch.setattr(run_module, "_start", start)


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


def test_timeout_closes_stdin_and_the_channel(monkeypatch):
    monkeypatch.setattr(run_module, "STOP_SECONDS", 0.01)
    proc = FakeProcess(["started\n"], None, forever=True)
    reply = reply_from(proc, monkeypatch, timeout=0.05)
    assert reply["complete"] is False
    assert reply["result"].startswith("Timed out after 0.05 s")
    assert proc.stdin.closed and proc.channel_closed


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


def test_show_asks_for_the_user_and_a_window():
    assert run_module._env(as_user=False, show=False) == {}
    assert run_module._env(as_user=True, show=False) == {"MESHLESS_AS": "user"}
    assert run_module._env(as_user=True, show=True) == {"MESHLESS_AS": "user", "MESHLESS_SHOW": "1"}
