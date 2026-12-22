"""Serving every client on this machine over Streamable HTTP, at http://127.0.0.1:<port>/mcp.

Whoever reaches the port can run commands as SYSTEM on every PC, and there is no sign-in, so it
takes only what comes from this machine and not from a web page: it listens on 127.0.0.1, takes no
Host but its own (a site whose name was pointed at 127.0.0.1 sends its own name) and no Origin at
all (a browser sends one, an MCP client does not).
"""

import asyncio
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
    """uvicorn, which also ends once there is new code and no call is running: whoever started it
    starts it again with the new code."""

    def __init__(self, config: uvicorn.Config, calls: Calls, code: NewCode):
        super().__init__(config)
        self._calls = calls
        self._code = code

    async def on_tick(self, counter: int) -> bool:
        if self._code.here and not self._calls.running:
            self.should_exit = True
        self._calls.closed = await super().on_tick(counter)
        return self._calls.closed


def server(mcp: MCPServer, port: int, code: NewCode) -> Server:
    security = TransportSecuritySettings(allowed_hosts=[f"{HOST}:{port}"], allowed_origins=[])
    calls = Calls(mcp.streamable_http_app(host=HOST, transport_security=security))
    app = RequestBodyLimitMiddleware(calls, DEFAULT_MAX_REQUEST_BODY_SIZE)
    return Server(uvicorn.Config(app, host=HOST, port=port, log_level="warning",
                                 timeout_graceful_shutdown=CLOSING_SECONDS), calls, code)


def serve(mcp: MCPServer, port: int) -> None:
    code = NewCode()
    with code.watched():
        asyncio.run(server(mcp, port, code).serve(), loop_factory=loop_factory())


def loop_factory():
    """On Windows libuv's loop: a client that drops its connection while asyncio's own accepts it
    closes the listening socket for good (CPython gh-93821), and the server lives on unreachable."""
    if sys.platform != "win32":
        return None
    import winloop  # noqa: PLC0415  installed on Windows only
    return winloop.new_event_loop
