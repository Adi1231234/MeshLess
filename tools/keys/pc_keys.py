"""Reads the keys that a PC's config lets in, over its `files` channel (docs/protocol.md). That needs
the client token alone, so it also works where no key of this computer is let in."""

import asyncio
import json
import struct

from meshless_mcp import forward

CONFIG = b"/C:/ProgramData/MeshLess/pipe.json"
MOST = 32768  # what one read answers at most; the config is far smaller
ANSWER_SECONDS = 30
# SFTP version 3: https://datatracker.ietf.org/doc/html/draft-ietf-secsh-filexfer-02
INIT, VERSION, OPEN, HANDLE, READ, DATA, CLOSE, STATUS = 1, 2, 3, 102, 5, 103, 4, 101


async def admin_keys(device: str) -> list[str]:
    """The lines of `admin_keys` in the config of `device`, as they are."""
    async with forward.stream(device, "files") as (reader, writer):
        async def ask(kind: int, body: bytes, expected: int) -> bytes:
            writer.write(struct.pack(">IB", len(body) + 1, kind) + body)
            size, answered = struct.unpack(">IB", await reader.readexactly(5))
            reply = await reader.readexactly(size - 1)
            if answered != expected:
                raise ConnectionError(f"its keys could not be read: {reply!r}")
            return reply

        try:
            async with asyncio.timeout(ANSWER_SECONDS):
                await ask(INIT, struct.pack(">I", 3), VERSION)
                name = struct.pack(">I", len(CONFIG)) + CONFIG
                # Request 1, to open for reading, with no attributes.
                opened = await ask(OPEN, struct.pack(">I", 1) + name + struct.pack(">II", 1, 0), HANDLE)
                # The answer, a request's id and the file's handle, begins a read and is all of a close.
                data = await ask(READ, opened + struct.pack(">QI", 0, MOST), DATA)
                # A file still open when the session ends stands in the hub's log as cut off.
                await ask(CLOSE, opened, STATUS)
        except (EOFError, TimeoutError) as error:
            raise ConnectionError(f"its keys could not be read: {error!r}") from error
    return json.loads(data[8:]).get("admin_keys") or []  # after the id and the length
