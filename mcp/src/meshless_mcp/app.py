"""The MCP server and what it tells the model; tools register on it with `tool` (tools/)."""

import functools
from collections.abc import Awaitable, Callable

import asyncssh
import httpx2
from mcp.server import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import Tool
from pc_lock.tools import add_tools

from .pcs import SYSTEM, targets_of

INSTRUCTIONS = """\
Runs commands and moves files on Windows PCs managed with MeshLess. Each PC is reached
directly (peer to peer) and over SSH; a small hub only introduces the two ends.

Typical flow: list_devices for the ids and who is online, then run_command, upload_file
or download_file with those ids. Pass several ids to run on many PCs at once.

run_command runs as SYSTEM, in a session with no desktop, so nothing appears on the screen of
whoever is at the PC. run_command_as_user runs as the person signed in at the screen, for
their own settings and programs. device_toast shows them a notification. device_power (reboot, shutdown,
sleep) refuses without confirm=True: always ask the user first, someone may be working at that PC.

Other agents use the same PCs, so a call that touches one says in `lock` whether it needs the PC to
itself, and waits for its turn. Choose "alone" when your result would be wrong or others would be
hurt if they worked there at the same time, "shared" for the rest. For a series that must not be
interrupted take hold(devices, why) once, pass its id as `lock`, and release it as soon as you can.

For long work pass `background` instead of a long timeout_seconds, and wait_run for its end. Never
use a scheduled task, a service or WMI just to make something outlive a call: nobody can follow or
stop it, and the PC would look free while it runs. When work must run out of our sight (such as an
installer that hands over to a service), keep a hold until it is over. In WSL run `wsl.exe ...`
itself, without nohup or &, and `docker run` without -d.
"""


class _Server(MCPServer):
    async def list_tools(self) -> list[Tool]:
        """`lock` listed as required, though a call without it is let through (tools/arguments.py)."""
        listed = await super().list_tools()
        for each in listed:
            if "lock" in each.input_schema["properties"]:
                each.input_schema = _requiring_lock(each.input_schema)
        return listed


def _requiring_lock(schema: dict) -> dict:
    lock = {key: value for key, value in schema["properties"]["lock"].items() if key != "default"}
    return schema | {"properties": schema["properties"] | {"lock": lock},
                     "required": [*schema.get("required", []), "lock"]}


mcp = _Server("MeshLess", instructions=INSTRUCTIONS)


# Failures a call can meet: a PC out of reach or a file missing (OSError, asyncssh), the hub
# (httpx2), this machine's setup (RuntimeError, config.py), or a refusal
# of the PC's line (pc_lock.Refused, a RuntimeError). Anything else is a bug.
_EXPECTED = (OSError, asyncssh.Error, httpx2.HTTPError, RuntimeError)


def tool[**P, R](function: Callable[P, Awaitable[R]]) -> Callable[P, Awaitable[R]]:
    """Registers `function` as a tool. The model sees an expected failure's message: from any
    other exception, MCPServer passes on only that the tool failed."""
    @functools.wraps(function)
    async def call(*args: P.args, **kwargs: P.kwargs) -> R:
        try:
            return await function(*args, **kwargs)
        except _EXPECTED as error:
            raise ToolError(str(error) or type(error).__name__) from error
    mcp.tool()(call)
    return call


add_tools(tool, SYSTEM, targets_of)
