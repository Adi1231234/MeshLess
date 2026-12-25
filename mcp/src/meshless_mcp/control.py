"""JSON-RPC calls to a PC's `control` channel, the one the site uses (docs/protocol.md)."""

import asyncio
import json
from typing import NamedTuple

from . import forward
from .kept import Kept, PerDevice
from .lost import told

ANSWER_SECONDS = 30


class Refused(RuntimeError):
    """The PC answered that it did not do it, and why."""

    def __init__(self, why: str, code: int | None = None):
        super().__init__(why)
        self.code = code  # docs/protocol.md


class _At(NamedTuple):
    """A forward to a PC's `control`: each connection to it is a channel of its own."""

    proc: asyncio.subprocess.Process
    host: str
    port: int


class _Line(Kept[_At]):
    async def _open(self) -> _At:
        at = _At(*await forward.start(self.device, "control", self._held))
        self._held.keep(self._until_ended(at))
        return at

    async def _until_ended(self, at: _At) -> None:
        await at.proc.wait()
        self.forget(at)

    def _end(self, at: _At) -> None:
        self.forget(at)
        forward.end(at.proc, self._held)

    def replace(self, at: _At) -> None:
        if self._now is at:  # else another call did it already
            self._end(at)


_lines = PerDevice(_Line)


def begin(device: str) -> None:
    """Starts connecting to `device` now, for a question that comes soon (`ask`)."""
    _lines[device].begin()


async def ask(device: str, method: str, params: dict) -> dict:
    """The result of `method`, one that is safe to ask twice, however long it takes. It goes over a
    forward kept for the next ones, since every command asks one (runs.py). When that broke, as
    when the PC's service restarted, a new one gets one more try."""
    line = _lines[device]
    at = await line.connection()
    try:
        return await _once(at, device, method, params)
    except OSError:
        line.replace(at)
    return await _once(await line.connection(), device, method, params)


async def _once(at: _At, device: str, method: str, params: dict) -> dict:
    reader, writer = await asyncio.open_connection(at.host, at.port)
    try:
        return await _ask(reader, writer, device, {"method": method, "params": params}, None)
    finally:
        writer.close()


async def close_all() -> None:
    """Every forward kept, ended."""
    await _lines.close_all()


async def call(device: str, method: str, params: dict) -> dict:
    """The result of `method` on `device`. It is sent once and never again: when no answer comes,
    whether it was done is not known, and the ConnectionError says so."""
    async with forward.stream(device, "control") as (reader, writer):
        return await _ask(reader, writer, device, {"method": method, "params": params}, ANSWER_SECONDS)


async def _ask(reader: asyncio.StreamReader, writer: asyncio.StreamWriter, device: str, request: dict,
               seconds: float | None) -> dict:
    line = b""
    why = told(device, f"{request['method']!r}")
    try:
        writer.write(json.dumps({"jsonrpc": "2.0", "id": 1, **request}).encode() + b"\n")
        line = await asyncio.wait_for(reader.readline(), seconds)
    except TimeoutError:
        why = f"{device} did not answer {request['method']!r} within {seconds} s"
    except OSError:
        pass  # the connection broke: no answer, as when it only closed
    if not line.endswith(b"\n"):
        raise ConnectionError(f"{why}, so it may or may not have been done")
    answer = json.loads(line)
    if "error" in answer:
        raise Refused(answer["error"]["message"], answer["error"]["code"])
    return answer["result"]
