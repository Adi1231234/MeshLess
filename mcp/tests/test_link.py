import asyncio
import sys
from pathlib import Path

import asyncssh
import pytest

from meshless_mcp import link
from meshless_mcp.config import Config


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
    monkeypatch.setattr(link, "_links", {})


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


def test_a_forward_that_never_gets_ready_is_ended_when_connecting_times_out(monkeypatch):
    started = []

    async def forward(*_args, **kwargs):
        started.append(await spawn(sys.executable, "-c", "import time; time.sleep(60)", **kwargs))
        return started[0]
    spawn = asyncio.create_subprocess_exec
    monkeypatch.setattr(link.asyncio, "create_subprocess_exec", forward)
    monkeypatch.setattr(link, "config", lambda: Config("https://hub.example", "token", Path("key"), "pipe"))
    monkeypatch.setattr(link, "CONNECT_SECONDS", 0.5)

    async def connect_then_close():
        pc = link.Link("pc-1")
        with pytest.raises(TimeoutError):
            await pc.connection()
        await asyncio.wait_for(pc.close(), 10)  # a forward left running would hold it forever

    asyncio.run(connect_then_close())
    assert started[0].returncode is not None
