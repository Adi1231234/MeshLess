"""Entry point: register every tool, then serve one client over stdio or, given a port, every
client over HTTP (shared/)."""

from . import tools  # noqa: F401  importing registers the tools
from .app import mcp
from .shared.port import port


def main() -> None:
    shared = port()
    if shared is None:
        mcp.run()
    else:
        from .shared.serve import serve  # noqa: PLC0415  serving one client on stdio needs none of it
        serve(mcp, shared)
