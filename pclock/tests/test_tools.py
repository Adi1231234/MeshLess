"""The four tools in a real MCP server, called by a real MCP client."""

import asyncio
import functools
import json
import socket

import psutil
import pytest
from mcp.client import Client
from mcp.server.mcpserver import Context, MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from processes import PATIENCE_S, other, pc, rows, said
from servers import server as following
from transcripts import chat

from pc_lock import tools, using
from pc_lock.tools import add_tools, caller_of

pytestmark = pytest.mark.anyio


async def targets_of(devices: list[str]) -> list:
    return [pc(device) for device in devices]


@pytest.fixture
def server() -> MCPServer:
    made = MCPServer("test")

    def tool(function) -> None:
        """As both servers do it: mcp passes on the text of a ToolError only."""

        @functools.wraps(function)
        async def call(**given: object) -> object:
            try:
                return await function(**given)
            except RuntimeError as error:
                raise ToolError(str(error)) from error

        made.tool()(call)

    async def start(ctx: Context) -> str:
        """A background command."""
        run = using("test", [pc("a", "ref")], "alone", "a run", background="with_me", caller=caller_of(ctx))
        async with run as turns, turns["a"] as turn:
            turn.goes_on("a.log")
        return turn.note()["running"]

    add_tools(tool, "test", targets_of)
    tool(start)

    return made


async def test_a_hold_is_taken_and_released(server):
    async with Client(server) as client:
        assert {"hold", "release", "wait_run", "stop_run"} < {tool.name for tool in (await client.list_tools()).tools}
        taken = (await client.call_tool("hold", {"devices": ["a", "b"], "why": "timing"})).structured_content
        assert taken["ends"] == "ends when your chat closes; release it yourself"
        assert [row["began"] is not None for row in rows()] == [True, True]
        released = await client.call_tool("release", {"id": taken["hold"]})
        assert released.content[0].text == f"{taken['hold']} is released."
        assert rows() == []
        again = await client.call_tool("release", {"id": taken["hold"]})
        assert again.is_error
        assert "ended at" in again.content[0].text


async def test_a_run_is_stopped_and_waited_for(server):
    async with Client(server) as client:
        assert "Running as r1" in (await client.call_tool("start", {})).content[0].text
        waits = asyncio.create_task(client.call_tool("wait_run", {"run": "r1"}))
        async with asyncio.timeout(PATIENCE_S), following():
            stopped = (await client.call_tool("stop_run", {"run": "r1"})).structured_content
            assert stopped == (await waits).structured_content
    assert stopped == {"run": "r1", "ended": "because it was stopped", "exit_code": 3, "log": "the log of ref"}


async def test_stop_run_returns_though_the_pc_says_nothing(server, monkeypatch):
    monkeypatch.setattr(tools, "STOP_S", 0.1)
    async with Client(server) as client:
        await client.call_tool("start", {})
        said_ = (await client.call_tool("stop_run", {"run": "r1"})).structured_content
    assert "is being stopped, but a has not said yet" in said_["ended"]
    assert rows()[0]["policy"] == "stop"


async def test_a_waiting_call_tells_the_chat_who_has_the_pc(server):
    told = asyncio.Queue()

    async def progress(*what) -> None:
        await told.put(what)

    with other("hold", "a") as process:
        await said(process)
        async with Client(server) as client, asyncio.timeout(PATIENCE_S):
            call = client.call_tool("hold", {"devices": ["a"], "why": "timing"}, progress_callback=progress)
            call = asyncio.create_task(call)
            assert "waiting for a, in use: alone, 0 min, h1: a script's hold" in (await told.get())[2]
            process.kill()
            assert (await call).structured_content["hold"] == "h2"


async def test_over_http_the_owner_is_the_calling_agent_of_the_calling_process(server):
    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        port = free.getsockname()[1]
    serving = asyncio.create_task(server.run_streamable_http_async(host="127.0.0.1", port=port))
    try:
        with other("client", f"http://127.0.0.1:{port}/mcp") as process:
            pid = int(await said(process))
            agent = chat(pid).subagent("1")
            process.stdin.write(f"{agent.calls().tool_use_id}\n")
            process.stdin.flush()
            assert json.loads(await said(process)) == {"hold": "h1", "ends": "with release, or when your turn ends"}
            row = rows()[0]
            assert (row["chat"], row["chat_born"]) == (pid, psutil.Process(pid).create_time())
            assert row["agent"] == str(agent.transcript)
            # Another chat's hold cannot be used or released.
            async with Client(server) as client:
                refused = await client.call_tool("release", {"id": "h1"})
            assert "belongs to another chat" in refused.content[0].text
    finally:
        serving.cancel()
        await asyncio.wait([serving])
