"""One JSON-RPC call to a PC's `control` channel, the one the site uses (docs/protocol.md)."""

import asyncio
import json

from . import forward
from .lost import told

ANSWER_SECONDS = 30


class Refused(Exception):
    """The PC answered that it did not do it, and why."""


async def call(device: str, method: str, params: dict) -> dict:
    """The result of `method` on `device`. It is sent once and never again: when no answer comes,
    whether it was done is not known, and the ConnectionError says so."""
    async with forward.stream(device, "control") as (reader, writer):
        return await _ask(reader, writer, device, {"method": method, "params": params})


async def _ask(reader: asyncio.StreamReader, writer: asyncio.StreamWriter, device: str, request: dict) -> dict:
    line = b""
    why = told(device, f"{request['method']!r}")
    try:
        writer.write(json.dumps({"jsonrpc": "2.0", "id": 1, **request}).encode() + b"\n")
        line = await asyncio.wait_for(reader.readline(), ANSWER_SECONDS)
    except TimeoutError:
        why = f"{device} did not answer {request['method']!r} within {ANSWER_SECONDS} s"
    except OSError:
        pass  # the connection broke: no answer, as when it only closed
    if not line.endswith(b"\n"):
        raise ConnectionError(f"{why}, so it may or may not have been done")
    answer = json.loads(line)
    if "error" in answer:
        raise Refused(answer["error"]["message"])
    return answer["result"]
