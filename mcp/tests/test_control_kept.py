"""Questions to a PC that may be asked twice go over one kept forward (control.py)."""

import asyncio
import json

import pytest

from meshless_mcp import control


class FakeProgram:
    def __init__(self):
        self.ended = asyncio.Event()

    async def wait(self):
        await self.ended.wait()


class FakePC:
    """Gives each question the next of `answers`, or hangs up on None."""

    def __init__(self, *answers: dict | None):
        self.answers, self.forwards = list(answers), []

    async def serve(self, reader, writer):
        json.loads(await reader.readline())
        if (answer := self.answers.pop(0)) is not None:
            writer.write(json.dumps(answer).encode() + b"\n")
        writer.close()

    def ask(self, monkeypatch, times: int = 1) -> list:
        """What each of `times` questions, one after another, came back with."""
        async def go():
            async with await asyncio.start_server(self.serve, "127.0.0.1", 0) as server:
                async def start(_device, target, _held):
                    self.forwards.append(target)
                    return FakeProgram(), *server.sockets[0].getsockname()[:2]

                monkeypatch.setattr(control.forward, "start", start)
                monkeypatch.setattr(control.forward, "end", lambda proc, _held: proc.ended.set())
                try:
                    return [await _outcome(control.ask("pc-1", "run.wait", {"id": "a"})) for _ in range(times)]
                finally:
                    await control.close_all()

        monkeypatch.setattr(control, "_lines", control.PerDevice(control._Line))
        return asyncio.run(asyncio.wait_for(go(), 10))


async def _outcome(asked):
    try:
        return await asked
    except (OSError, control.Refused) as error:
        return error


def test_one_forward_serves_every_question(monkeypatch):
    pc = FakePC({"result": {"over": False}}, {"result": {"over": True}})
    assert pc.ask(monkeypatch, 2) == [{"over": False}, {"over": True}]
    assert pc.forwards == ["control"]


def test_a_forward_that_broke_is_made_anew_once(monkeypatch):
    pc = FakePC(None, {"result": {"over": True}})
    assert pc.ask(monkeypatch) == [{"over": True}]
    assert pc.forwards == ["control"] * 2


def test_a_pc_that_hangs_up_twice_is_an_error(monkeypatch):
    assert isinstance(FakePC(None, None).ask(monkeypatch)[0], ConnectionError)


@pytest.mark.parametrize("code", [2, 3, -32601])
def test_a_refusal_has_its_code_and_is_not_asked_again(monkeypatch, code):
    pc = FakePC({"error": {"code": code, "message": "no"}})
    refused = pc.ask(monkeypatch)[0]
    assert (str(refused), refused.code) == ("no", code)
    assert pc.forwards == ["control"]
