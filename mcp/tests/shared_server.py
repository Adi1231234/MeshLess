"""A shared server on a free port with one tool, `work`, that tells how each call of it went."""

import asyncio
import socket
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path

import httpx2
from mcp.server import MCPServer

from meshless_mcp.shared.newcode import NewCode
from meshless_mcp.shared.serve import HOST, Server, loop_factory, server

OLD_PROTOCOL = "2025-11-25"
_ACCEPT = {"Accept": "application/json, text/event-stream"}


class Shared:
    def __init__(self, folder: Path):
        with socket.socket() as free:
            free.bind((HOST, 0))
            self.port = free.getsockname()[1]
        self.url = f"http://{HOST}:{self.port}/mcp"
        self.folder = folder  # its code: a source file written here is new
        self.calls: dict[str, str] = {}  # each call's name, and what became of it
        self.may_end = asyncio.Event()
        mcp = MCPServer("test")
        mcp.tool()(self.work)
        self.server: Server = server(mcp, self.port, NewCode([folder]))
        self.served: asyncio.Task[None]

    async def work(self, name: str) -> str:
        self.calls[name] = "running"
        try:
            await self.may_end.wait()
        except asyncio.CancelledError:
            self.calls[name] = "stopped"
            raise
        self.calls[name] = "done"
        return name

    async def until(self, true: Callable[[], bool]) -> None:
        async with asyncio.timeout(10):
            while not true():  # noqa: ASYNC110  uvicorn tells of its start by no event
                await asyncio.sleep(0.01)


def serving(test: Callable[[Shared], Awaitable[None]], folder: Path) -> None:
    """Runs `test` beside a shared server, on the loop the real one uses."""
    async def run() -> None:
        shared = Shared(folder)
        shared.served = asyncio.create_task(shared.server.serve())
        await shared.until(lambda: shared.server.started)
        try:
            await test(shared)
        finally:
            shared.server.should_exit = True
            await shared.served
    asyncio.run(run(), loop_factory=loop_factory())


def message(method: str, call_id: int | None = None, **params) -> dict:
    return {"jsonrpc": "2.0", "method": method, "params": params} | ({} if call_id is None else {"id": call_id})


def work(name: str) -> dict:
    return message("tools/call", 1, name="work", arguments={"name": name})


@asynccontextmanager
async def old_client(shared: Shared) -> AsyncIterator[httpx2.AsyncClient]:
    """A client of the protocol before 2026-07-28, its session open."""
    async with httpx2.AsyncClient(headers=_ACCEPT, timeout=10) as http:
        opened = await http.post(shared.url, json=message(
            "initialize", 0, protocolVersion=OLD_PROTOCOL, capabilities={}, clientInfo={"name": "t", "version": "1"}))
        http.headers |= {"Mcp-Session-Id": opened.headers["mcp-session-id"], "Mcp-Protocol-Version": OLD_PROTOCOL}
        await http.post(shared.url, json=message("notifications/initialized"))
        yield http
