"""The FastMCP application and what it tells the model; tools register on it (tools/)."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from mcp.server.fastmcp import FastMCP

from .link import close_all

INSTRUCTIONS = """\
Runs commands and moves files on Windows PCs managed with meshless. Each PC is reached
directly (peer to peer) and over SSH; a small hub only introduces the two ends.

Typical flow: list_devices for the ids and who is online, then run_command, upload_file
or download_file with those ids. Pass several ids to run on many PCs at once.

Commands run as a local administrator account with full rights, in a session with no desktop,
so nothing appears on the screen of whoever is at the PC. device_power refuses without
confirm=True: always ask the user first, someone may be working at that PC.
"""


@asynccontextmanager
async def _lifespan(_: FastMCP) -> AsyncIterator[None]:
    try:
        yield
    finally:
        await close_all()


mcp = FastMCP("meshless", instructions=INSTRUCTIONS, lifespan=_lifespan)

