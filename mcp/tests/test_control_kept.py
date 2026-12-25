"""Questions to a PC that may be asked twice go over one kept forward (control.py)."""

import asyncio
import gc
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


def _begun(monkeypatch, start, then) -> object:
    """What `then` returns, after a forward was begun for a question to come."""
    async def go():
        monkeypatch.setattr(control.forward, "start", start)
        monkeypatch.setattr(control.forward, "end", lambda proc, _held: proc.ended.set())
        asyncio.get_running_loop().set_exception_handler(lambda _loop, context: unseen.append(context))
        control.begin("pc-1")
        await asyncio.sleep(0)
        try:
            return await then()
        finally:
            await control.close_all()

    unseen = []
    monkeypatch.setattr(control, "_lines", control.PerDevice(control._Line))
    result = asyncio.run(asyncio.wait_for(go(), 10))
    gc.collect()  # a failure nobody looked at is told only now
    assert unseen == []
    return result


def test_a_question_shares_the_forward_begun_for_it(monkeypatch):
    started = []

    async def start(*_):
        started.append(FakeProgram())
        await asyncio.sleep(0.01)
        return started[-1], "127.0.0.1", 1

    async def twice():
        control.begin("pc-1")
        first = await control._lines["pc-1"].connection()
        control.begin("pc-1")
        return first is await control._lines["pc-1"].connection()

    assert _begun(monkeypatch, start, twice) and len(started) == 1
    assert started[0].ended.is_set()


def test_a_forward_that_failed_before_the_question_is_tried_again_by_it(monkeypatch):
    started = []

    async def start(*_):
        started.append(1)
        raise ConnectionError("could not reach pc-1")

    async def ask():
        assert not control._lines["pc-1"].open
        return await _outcome(control.ask("pc-1", "run.wait", {"id": "a"}))

    assert "could not reach pc-1" in str(_begun(monkeypatch, start, ask))
    assert len(started) == 2


def test_a_forward_still_being_made_ends_with_everything_else(monkeypatch):
    ended = []

    async def start(*_):
        try:
            await asyncio.Event().wait()
        finally:
            ended.append(True)

    _begun(monkeypatch, start, lambda: asyncio.sleep(0))
    assert ended == [True]
