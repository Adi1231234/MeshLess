"""One JSON-RPC call to a PC's `control` channel, the one the site uses (docs/protocol.md)."""

import asyncio
import json

from . import forward
from .held import Held
from .lost import told

ANSWER_SECONDS = 30


class Refused(Exception):
    """The PC answered that it did not do it, and why."""


async def call(device: str, method: str, params: dict) -> dict:
    """The result of `method` on `device`. It is sent once and never again: when no answer comes,
    whether it was done is not known, and the ConnectionError says so."""
    held = Held()  # this call's forward and what reads its log
    proc = None
    try:
        try:
            async with asyncio.timeout(forward.CONNECT_SECONDS):
                proc, host, port = await forward.start(device, "control", held)
                reader, writer = await asyncio.open_connection(host, port)
        except OSError as error:  # a TimeoutError is one, with no message
            why = str(error) or f"no connection within {forward.CONNECT_SECONDS} s"
            raise ConnectionError(f"could not reach {device}: {why}") from error
        try:
            return await _ask(reader, writer, device, {"method": method, "params": params})
        finally:
            writer.close()
    finally:
        if proc is not None:
            forward.end(proc, held)
        await held.all_ended()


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
