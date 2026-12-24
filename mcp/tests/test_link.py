import asyncio
import sys
from pathlib import Path

import asyncssh
import pytest

from meshless_mcp import forward, link
from meshless_mcp.config import Config
from meshless_mcp.kept import PerDevice


class FakeConnection:
    def __init__(self, closed: bool):
        self.closed = closed

    def is_closed(self) -> bool:
        return self.closed


def connections(monkeypatch: pytest.MonkeyPatch, *handed_out: FakeConnection) -> None:
    queue = iter(handed_out)

    async def connection(_self):
        return next(queue)
    monkeypatch.setattr(link.Link, "connection", connection)
    monkeypatch.setattr(link, "_links", PerDevice(link.Link))


def refused_on(dead: FakeConnection):
    async def opening(conn):
        if conn is dead:
            raise asyncssh.ChannelOpenError(asyncssh.OPEN_CONNECT_FAILED, "SSH connection closed")
        return "opened"
    return opening


def test_a_connection_found_closed_while_opening_gets_one_more_try(monkeypatch):
    dead, alive = FakeConnection(closed=True), FakeConnection(closed=False)
    connections(monkeypatch, dead, alive)
    assert asyncio.run(link.channel("pc-1", refused_on(dead))) == "opened"


def test_a_channel_refused_on_an_open_connection_is_not_tried_again(monkeypatch):
    refusing = FakeConnection(closed=False)
    connections(monkeypatch, refusing)
    with pytest.raises(asyncssh.ChannelOpenError):
        asyncio.run(link.channel("pc-1", refused_on(refusing)))


def test_a_forward_that_hangs_is_ended_and_the_caller_told(monkeypatch):
    started = []

    async def start(*_args, **kwargs):
        started.append(await spawn(sys.executable, "-c", "import time; time.sleep(60)", **kwargs))
        return started[0]
    spawn = asyncio.create_subprocess_exec
    monkeypatch.setattr(forward.asyncio, "create_subprocess_exec", start)
    monkeypatch.setattr(forward, "config", lambda: Config("https://hub.example", "token", Path("key"), "pipe"))
    monkeypatch.setattr(forward, "HUNG_SECONDS", 0.5)

    async def connect_then_close():
        pc = link.Link("pc-1")
        with pytest.raises(ConnectionError, match=r"^the pipe hung: it said nothing in 0\.5 s$"):
            await pc.connection()
        await asyncio.wait_for(pc.close(), 10)  # a forward left running would hold it forever

    asyncio.run(connect_then_close())
    assert started[0].returncode is not None


def attempts(monkeypatch: pytest.MonkeyPatch, outcome) -> list[int]:
    """Link._open made to take a moment and then return or raise `outcome`; counts its calls."""
    made = []

    async def open_(_self):
        made.append(1)
        await asyncio.sleep(0.2)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome
    monkeypatch.setattr(link.Link, "_open", open_)
    return made


def test_calls_that_come_while_connecting_share_that_one_attempt_and_its_failure(monkeypatch):
    made = attempts(monkeypatch, ConnectionError("pc-1 is not connected to the hub"))

    async def ten_calls():
        pc = link.Link("pc-1")
        return await asyncio.gather(*(pc.connection() for _ in range(10)), return_exceptions=True)

    failures = asyncio.run(asyncio.wait_for(ten_calls(), 1))  # one after another took 2 s
    assert len(made) == 1
    assert all(isinstance(f, ConnectionError) for f in failures)


def test_a_call_that_gives_up_leaves_the_attempt_to_the_others(monkeypatch):
    conn = FakeConnection(closed=False)
    made = attempts(monkeypatch, conn)

    async def one_gives_up():
        pc = link.Link("pc-1")
        quitter, stayer = asyncio.create_task(pc.connection()), asyncio.create_task(pc.connection())
        await asyncio.sleep(0.05)
        quitter.cancel()
        assert await stayer is conn
        assert await pc.connection() is conn  # kept for the calls after it

    asyncio.run(one_gives_up())
    assert len(made) == 1
