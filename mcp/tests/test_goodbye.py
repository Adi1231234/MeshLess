"""However this process lets go of a PC, the forward ends by itself, so it tells the PC first."""

import asyncio
import sys

import pytest

from meshless_mcp import forward, link
from meshless_mcp.held import Held

SAID = 7  # the exit code of a forward that saw its stdin close and had the time to say goodbye
WAITS = f"import sys, time; print('up', flush=True); sys.stdin.read(); time.sleep(0.3); sys.exit({SAID})"
HANGS = "import time; print('up', flush=True); time.sleep(60)"


async def program(script: str) -> asyncio.subprocess.Process:
    proc = await asyncio.create_subprocess_exec(sys.executable, "-c", script, stdin=asyncio.subprocess.PIPE,
                                                stdout=asyncio.subprocess.PIPE)
    await proc.stdout.readline()
    return proc


class FakeConnection:
    def __init__(self):
        self.closed = asyncio.Event()

    def close(self) -> None:
        self.closed.set()

    async def wait_closed(self) -> None:
        await self.closed.wait()


def ended_by(monkeypatch: pytest.MonkeyPatch, let_go) -> int | None:
    """The exit code of the forward of a connected Link that `let_go` ended."""
    started = []

    async def start(_device, _target, _held):
        started.append(await program(WAITS))
        return started[0], "127.0.0.1", 1

    async def connect(*_args, **_kwargs):
        return FakeConnection()
    monkeypatch.setattr(forward, "start", start)
    monkeypatch.setattr(link.asyncssh, "connect", connect)
    monkeypatch.setattr(link.asyncssh, "read_private_key", lambda path: path)
    monkeypatch.setattr(link, "config", lambda: type("Config", (), {"key": "key"}))

    async def go():
        pc = link.Link("pc-1")
        await pc.connection()
        await let_go(pc)
    asyncio.run(go())
    return started[0].returncode


def test_closing_a_link_lets_its_forward_say_goodbye(monkeypatch):
    assert ended_by(monkeypatch, link.Link.close) == SAID


def test_so_does_the_loop_ending_under_an_open_link(monkeypatch):
    async def nothing(_pc):
        await asyncio.sleep(0)
    assert ended_by(monkeypatch, nothing) == SAID


def test_a_forward_that_does_not_end_is_stopped(monkeypatch):
    monkeypatch.setattr(forward, "ENDING_SECONDS", 0.2, raising=False)

    async def go():
        held, proc = Held(), await program(HANGS)
        forward.end(proc, held)
        await asyncio.wait_for(held.all_ended(), 10)
        return proc.returncode
    assert asyncio.run(go()) not in (None, 0)
