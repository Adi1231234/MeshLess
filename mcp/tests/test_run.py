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
    def write(self, _data: str) -> None:
        pass


class FakeProcess:
    def __init__(self, chunks: list[str], exit_status: int | None, error: Exception | None = None):
        self.stdin = FakeStdin()
        self.stdout = FakeStream(chunks, error)
        self.stderr = FakeStream([], error)
        self.exit_status = exit_status

    async def wait_closed(self) -> None:
        pass


def reply_from(proc: FakeProcess, monkeypatch: pytest.MonkeyPatch) -> dict:
    async def start(_device: str, _as_user: bool) -> FakeProcess:
        return proc
    monkeypatch.setattr(run_module, "_start", start)
    return asyncio.run(run_module.run("pc-1", "Get-Date", 30))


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
