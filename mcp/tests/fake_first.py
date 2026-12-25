"""For the tests: a PC nothing is connected to yet. Only its forwards, SSH and `control` are fake."""

import asyncio
import gc
import json
from collections.abc import Awaitable, Callable

import pytest
from fake_process import FakeProcess

from meshless_mcp import control, forward, link, spare
from meshless_mcp.closing import close_all
from meshless_mcp.config import Config
from meshless_mcp.held import Held
from meshless_mcp.kept import PerDevice


class FakeForward:
    def __init__(self):
        self.ended = asyncio.Event()

    async def wait(self) -> None:
        await self.ended.wait()


class FakeSSH:
    def __init__(self):
        self.closed = asyncio.Event()

    async def create_process(self, *_: object, **__: object) -> FakeProcess:
        return FakeProcess(["hi"], 0)

    def is_closed(self) -> bool:
        return self.closed.is_set()

    def close(self) -> None:
        self.closed.set()

    async def wait_closed(self) -> None:
        await self.closed.wait()


class FirstPC:
    """`fails` has the targets whose forward ends with an error, `hangs` those that never get ready.
    `answer` is what `control` says to every question; None hangs up, as a pipe without it does."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch):
        self.fails, self.hangs = set(), set()
        self.answer: dict | None = {"result": {"over": True, "exit": 0, "programs": []}}
        self.begun: list[str] = []
        self.both_begun = asyncio.Event()
        self.cancelled: list[str] = []
        self.forwards: list[FakeForward] = []
        self.ssh: list[FakeSSH] = []
        monkeypatch.setattr(forward, "start", self._start)
        monkeypatch.setattr(forward, "end", self._end)
        monkeypatch.setattr(link.asyncssh, "connect", self._connect)
        monkeypatch.setattr(link.asyncssh, "read_private_key", lambda path: path)
        monkeypatch.setattr(link, "config", lambda: Config("https://hub.example", "token", "key", "pipe"))
        monkeypatch.setattr(link, "_links", PerDevice(link.Link))
        monkeypatch.setattr(control, "_lines", PerDevice(control._Line))
        monkeypatch.setattr(spare, "_ahead", {})
        monkeypatch.setattr(spare, "_held", Held())

    async def _start(self, _device: str, target: str, _held: Held) -> tuple[FakeForward, str, int]:
        self.begun.append(target)
        if set(self.begun) == {"control", "ssh"}:
            self.both_begun.set()
        try:
            await (asyncio.Event().wait() if target in self.hangs else asyncio.sleep(0.02))
        except asyncio.CancelledError:
            self.cancelled.append(target)
            raise
        if target in self.fails:
            raise ConnectionError("no direct path")
        self.forwards.append(FakeForward())
        return self.forwards[-1], "127.0.0.1", self._port

    def _end(self, proc: FakeForward, held: Held) -> asyncio.Task:
        proc.ended.set()
        return held.keep(proc.wait())

    async def _connect(self, *_: object, **__: object) -> FakeSSH:
        self.ssh.append(FakeSSH())
        return self.ssh[-1]

    async def _control(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        json.loads(await reader.readline())
        if self.answer is not None:
            writer.write(json.dumps({"jsonrpc": "2.0", "id": 1, **self.answer}).encode() + b"\n")
        writer.close()

    def during[T](self, work: Callable[[], Awaitable[T]]) -> T:
        """What `work()` returned. Once all is closed nothing may be open, nor any error unseen."""
        unseen = []

        async def go() -> T:
            asyncio.get_running_loop().set_exception_handler(lambda _loop, context: unseen.append(context))
            async with await asyncio.start_server(self._control, "127.0.0.1", 0) as server:
                self._port = server.sockets[0].getsockname()[1]
                try:
                    return await work()
                finally:
                    await close_all()

        result = asyncio.run(asyncio.wait_for(go(), 10))
        gc.collect()  # an error nobody looked at is told only now
        assert unseen == []
        assert all(proc.ended.is_set() for proc in self.forwards) and all(ssh.is_closed() for ssh in self.ssh)
        return result
