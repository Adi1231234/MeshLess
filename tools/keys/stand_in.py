"""For the tests: a server here in the place of one of a PC's services."""

import asyncio
from contextlib import asynccontextmanager

from meshless_mcp import forward


def against(monkeypatch, target: str, serve, call):
    """What `call()` returns, with `serve` answering for `target` on pc-1."""
    async def go():
        async with await asyncio.start_server(serve, "127.0.0.1", 0) as server:
            @asynccontextmanager
            async def stream(device, asked):
                assert (device, asked) == ("pc-1", target)
                reader, writer = await asyncio.open_connection(*server.sockets[0].getsockname())
                try:
                    yield reader, writer
                finally:
                    writer.close()
            monkeypatch.setattr(forward, "stream", stream)
            return await call()

    return asyncio.run(asyncio.wait_for(go(), 10))
