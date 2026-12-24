"""Entry point: register every tool, then serve one client over stdio or, given a port, every
client over HTTP (shared/)."""

import asyncio

from . import tools  # noqa: F401  importing registers the tools
from .app import mcp
from .following import followed
from .shared.port import port


def main() -> None:
    shared = port()
    if shared is None:
        asyncio.run(followed(mcp.run_stdio_async()))
    else:
        from .shared.serve import loop_factory, serve  # noqa: PLC0415  serving one client on stdio needs none of it
        asyncio.run(followed(serve(mcp, shared)), loop_factory=loop_factory())
