"""The tool calls in progress over HTTP: counted, and stopped when their client goes.

Only a tool call counts as work: a client also holds a listening stream open for as long as it
lives (a GET, or a POST of `subscriptions/listen` since protocol 2026-07-28), which must not keep
old code running.

Closing a request cancels its call in protocol 2026-07-28 (the SDK does that). Before it, a client
cancels with `notifications/cancelled`, which needs a session, and there a closed request stops
nothing: the SDK lets the call run on (measured). A client that ended would leave its command
running, so here a closed request sends that notification for it.
"""

import json
from collections.abc import Callable

from mcp.server.streamable_http import MCP_SESSION_ID_HEADER
from starlette.datastructures import Headers
from starlette.responses import Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send


class Calls:
    """The app, its tool calls counted in `running`. Once `closed`, a new one is refused before it
    starts, so stopping the server never cuts it. Each request body must arrive as one message, as
    the SDK's RequestBodyLimitMiddleware hands it on."""

    def __init__(self, app: ASGIApp):
        self._app = app
        self.running = 0
        self.closed = False
        self._on_closed: Callable[[], None] | None = None

    def close_when_idle(self, on_closed: Callable[[], None]) -> None:
        """Closes now, or when the last running call ends, and then calls `on_closed`."""
        self._on_closed = on_closed
        self._close_if_idle()

    def _close_if_idle(self) -> None:
        if self._on_closed and not self.running:
            self.closed = True
            self._on_closed()

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] != "POST":
            await self._app(scope, receive, send)
            return
        first = await receive()
        call_id = _call_id(first.get("body", b""))
        if call_id is None:
            await self._app(scope, _then(first, receive), send)
            return
        if self.closed:
            await Response("Restarting: nothing ran, call again", 503)(scope, receive, send)
            return
        if MCP_SESSION_ID_HEADER in Headers(scope=scope):
            receive = self._cancelling(call_id, dict(scope), receive)
        self.running += 1
        try:
            await self._app(scope, _then(first, receive), send)
        finally:
            self.running -= 1
            self._close_if_idle()

    def _cancelling(self, call_id: str | int, scope: Scope, receive: Receive) -> Receive:
        """`receive`, which cancels the call in its session when its client goes."""
        cancel = json.dumps({"jsonrpc": "2.0", "method": "notifications/cancelled",
                             "params": {"requestId": call_id, "reason": "the client closed the request"}})

        async def receiving() -> Message:
            message = await receive()
            if message["type"] == "http.disconnect":
                body = {"type": "http.request", "body": cancel.encode()}
                await self._app(scope, _then(body, receive), _nowhere)
            return message
        return receiving


def _call_id(body: bytes) -> str | int | None:
    """The id of the tool call a JSON-RPC body asks for, or None when it asks for anything else."""
    try:
        message = json.loads(body)
    except ValueError:
        return None
    is_call = isinstance(message, dict) and message.get("method") == "tools/call"
    return message.get("id") if is_call else None


def _then(first: Message, receive: Receive) -> Receive:
    """A `receive` that gives `first`, already taken, and then the rest."""
    waiting = [first]

    async def receiving() -> Message:
        return waiting.pop() if waiting else await receive()
    return receiving


async def _nowhere(_: Message) -> None:
    """Where the answer to a request no client sent goes."""
