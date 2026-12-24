"""One call over a PC's control channel. The forward is a fake program, the PC a server here."""

import asyncio
import json
import sys
from pathlib import Path

import pytest

from meshless_mcp import control, forward
from meshless_mcp.config import Config

CONFIRMED = {"action": "restart", "confirm": True}


class FakePC:
    """Answers `answer`, or nothing; then hangs up, unless it `hangs`."""

    def __init__(self, answer: bytes = b"", hangs: bool = False, ready: bool = True):
        self.answer, self.hangs, self.ready = answer, hangs, ready
        self.asked, self.forwards, self.programs = [], [], []

    async def serve(self, reader, writer):
        self.asked.append(json.loads(await reader.readline()))
        writer.write(self.answer)
        if self.hangs:
            await reader.read()  # until the caller hangs up
        writer.close()

    def power(self, monkeypatch) -> dict:
        """What the call returns, once the forward it started has ended."""
        spawn = asyncio.create_subprocess_exec

        async def go():
            async with await asyncio.start_server(self.serve, "127.0.0.1", 0) as server:
                line = f"ready 127.0.0.1:{server.sockets[0].getsockname()[1]}"
                script = (f"import sys; print({line!r}, flush=True); sys.stdin.read()" if self.ready
                          else "import sys; sys.exit('pc-1 is not connected to the hub')")

                async def start(*command, **kwargs):
                    self.forwards.append(command)
                    self.programs.append(await spawn(sys.executable, "-c", script, **kwargs))
                    return self.programs[-1]
                monkeypatch.setattr(forward.asyncio, "create_subprocess_exec", start)
                return await control.call("pc-1", "power", CONFIRMED)

        monkeypatch.setattr(forward, "config", lambda: Config("https://hub.example", "token", Path("key"), "pipe"))
        try:
            return asyncio.run(asyncio.wait_for(go(), 30))
        finally:
            # 0: it saw its stdin close and ended by itself, so a real one tells the PC first.
            assert [program.returncode for program in self.programs] == [0 if self.ready else 1]


def test_the_pc_is_asked_once_and_its_result_comes_back(monkeypatch):
    pc = FakePC(b'{"jsonrpc":"2.0","id":1,"result":{"seconds":5}}\n', hangs=True)
    assert pc.power(monkeypatch) == {"seconds": 5}
    assert pc.asked == [{"jsonrpc": "2.0", "id": 1, "method": "power", "params": CONFIRMED}]
    assert pc.forwards == [("pipe", "forward", "--device", "pc-1", "--target", "control", "--until-stdin-closes")]


def test_a_refusal_carries_the_pcs_reason(monkeypatch):
    pc = FakePC(b'{"jsonrpc":"2.0","id":1,"error":{"code":2,"message":"access is denied"}}\n', hangs=True)
    with pytest.raises(control.Refused, match=r"^access is denied$"):
        pc.power(monkeypatch)


def test_a_lost_connection_leaves_it_not_known_and_is_not_tried_again(monkeypatch):
    pc = FakePC()
    with pytest.raises(ConnectionError, match="was lost before 'power' ended, so it may or may not have been done"):
        pc.power(monkeypatch)
    assert len(pc.asked) == 1


def test_an_answer_is_not_waited_for_forever(monkeypatch):
    monkeypatch.setattr(control, "ANSWER_SECONDS", 0.2)
    with pytest.raises(ConnectionError, match=r"did not answer 'power' within 0\.2 s, so it may or may not"):
        FakePC(hangs=True).power(monkeypatch)


def test_a_pc_out_of_reach_is_asked_nothing(monkeypatch):
    pc = FakePC(ready=False)
    with pytest.raises(ConnectionError, match=r"^could not reach pc-1: pc-1 is not connected to the hub$"):
        pc.power(monkeypatch)
    assert pc.asked == []
