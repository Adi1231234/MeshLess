"""The MCP server and what it tells the model; tools register on it with `tool` (tools/)."""

import functools
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

import asyncssh
import httpx2
from mcp.server import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

from . import link, spare

INSTRUCTIONS = """\
Runs commands and moves files on Windows PCs managed with MeshLess. Each PC is reached
directly (peer to peer) and over SSH; a small hub only introduces the two ends.

Typical flow: list_devices for the ids and who is online, then run_command, upload_file
or download_file with those ids. Pass several ids to run on many PCs at once.

run_command runs as SYSTEM, in a session with no desktop, so nothing appears on the screen of
whoever is at the PC. run_command_as_user runs as the person signed in at the screen, for
their own settings and programs. device_toast shows them a notification. device_power (reboot, shutdown,
sleep) refuses without confirm=True: always ask the user first, someone may be working at that PC.
"""


@asynccontextmanager
async def _lifespan(_: MCPServer) -> AsyncIterator[None]:
    try:
        yield
    finally:
        await spare.close_all()
        await link.close_all()


mcp = MCPServer("MeshLess", instructions=INSTRUCTIONS, lifespan=_lifespan)


# Failures a call can meet: a PC out of reach or a file missing (OSError, asyncssh), the hub
# (httpx2), this machine's setup (RuntimeError, config.py). Anything else is a bug.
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
