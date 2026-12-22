"""Serving every client on this machine over Streamable HTTP, at http://127.0.0.1:<port>/mcp.

Whoever reaches the port can run commands as SYSTEM on every PC, and there is no sign-in, so it
takes only what comes from this machine and not from a web page: it listens on 127.0.0.1, takes no
Host but its own (a site whose name was pointed at 127.0.0.1 sends its own name) and no Origin at
all (a browser sends one, an MCP client does not).
"""

import asyncio
import socket
import sys

import uvicorn
from mcp.server import MCPServer
from mcp.server.transport_security import (
    DEFAULT_MAX_REQUEST_BODY_SIZE,
    RequestBodyLimitMiddleware,
    TransportSecuritySettings,
)

from .calls import Calls
from .newcode import NewCode

HOST = "127.0.0.1"
# Once no call runs, only the clients' listening streams are open, and they never end by themselves.
CLOSING_SECONDS = 3


class Server(uvicorn.Server):
    """uvicorn, which new code also ends, once no call is running: whoever started it starts it
    again with the new code."""

    def __init__(self, config: uvicorn.Config, calls: Calls, code: NewCode):
        super().__init__(config)
        self._calls = calls
        self._code = code

    async def serve(self, sockets: list[socket.socket] | None = None) -> None:
        loop = asyncio.get_running_loop()
        # The watch tells of a change on a thread of its own.
        with self._code.watched(lambda: loop.call_soon_threadsafe(self._calls.close_when_idle, self._end)):
            await super().serve(sockets)

    def _end(self) -> None:
        self.should_exit = True


def server(mcp: MCPServer, port: int, code: NewCode) -> Server:
    security = TransportSecuritySettings(allowed_hosts=[f"{HOST}:{port}"], allowed_origins=[])
    calls = Calls(mcp.streamable_http_app(host=HOST, transport_security=security))
    app = RequestBodyLimitMiddleware(calls, DEFAULT_MAX_REQUEST_BODY_SIZE)
    return Server(uvicorn.Config(app, host=HOST, port=port, log_level="warning",
                                 timeout_graceful_shutdown=CLOSING_SECONDS), calls, code)


def serve(mcp: MCPServer, port: int) -> None:
    asyncio.run(server(mcp, port, NewCode()).serve(), loop_factory=loop_factory())


def loop_factory():
    """On Windows libuv's loop: a client that drops its connection while asyncio's own accepts it
    closes the listening socket for good (CPython gh-93821), and the server lives on unreachable."""
    if sys.platform != "win32":
        return None
    import winloop  # noqa: PLC0415  installed on Windows only
    return winloop.new_event_loop
