import asyncio

import pytest
from mcp.client.client import Client
from mcp.server.mcpserver.exceptions import ToolError

from meshless_mcp import tools  # noqa: F401  importing registers the tools
from meshless_mcp.app import mcp, tool


async def _unreachable() -> str:
    raise ConnectionError("could not reach pc-1")


async def _buggy() -> str:
    return {}["missing"]


@pytest.fixture
def as_tool(monkeypatch):
    """`tool`, without leaving a test's functions among the real tools."""
    monkeypatch.setattr(mcp, "tool", lambda: lambda function: function)
    return tool


def test_an_expected_failure_reaches_the_model_with_its_message(as_tool):
    with pytest.raises(ToolError, match="could not reach pc-1"):
        asyncio.run(as_tool(_unreachable)())


def test_a_bug_stays_what_it_is(as_tool):
    with pytest.raises(KeyError):
        asyncio.run(as_tool(_buggy)())


def _with_client(use):
    async def go():
        async with Client(mcp) as client:
            return await use(client)
    return asyncio.run(go())


def test_the_tools_that_touch_a_pc_are_listed_with_lock_as_required():
    listed = _with_client(lambda client: client.list_tools()).tools
    lock = {t.name: t.input_schema["properties"]["lock"] for t in listed if "lock" in t.input_schema["properties"]}
    assert set(lock) == {"run_command", "run_command_as_user", "upload_file", "download_file", "device_power"}
    assert all("lock" in t.input_schema["required"] for t in listed if t.name in lock)
    assert not any("default" in schema for schema in lock.values())
    assert {"hold", "release", "wait_run", "stop_run"} <= {t.name for t in listed}


@pytest.mark.parametrize(("name", "arguments"), [
    ("run_command", {"devices": ["pc-1"], "command": "1"}),
    ("run_command_as_user", {"devices": ["pc-1"], "command": "1"}),
    ("upload_file", {"device": "pc-1", "local_path": __file__, "remote_path": r"C:\a"}),
    ("download_file", {"device": "pc-1", "remote_path": r"C:\a", "local_path": __file__}),
    ("device_power", {"devices": ["pc-1"], "action": "sleep", "confirm": True})])
def test_a_chat_that_still_has_the_old_tools_is_told_what_to_add(line, name, arguments):
    told = _with_client(lambda client: client.call_tool(name, arguments))
    assert told.is_error and "Not run." in told.content[0].text and 'lock="alone"' in told.content[0].text
    assert line.asked == []
