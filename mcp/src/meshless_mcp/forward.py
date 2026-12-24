"""One `MeshLess-pipe forward` as a program of this process: a local port that leads to one of a
PC's services (docs/protocol.md, Data channels)."""

import asyncio
import os
from collections import deque

from .config import config
from .held import Held

# The most a connection through a new forward may take: the hub calls the forward makes, its own
# shorter limit to find a path (docs/protocol.md, Signaling), and SSH sign-in where there is one,
# which takes well under a second.
CONNECT_SECONDS = 40
# How long a forward may take to end by itself. It takes well under a second.
ENDING_SECONDS = 3


async def start(device: str, target: str, held: Held) -> tuple[asyncio.subprocess.Process, str, int]:
    """A forward to `target` on `device`, once it is ready, and the host and port it listens on.
    The caller ends it with `end`; one that does not get ready is ended here."""
    cfg = config()
    env = os.environ | {"MESHLESS_HUB": cfg.hub, "MESHLESS_TOKEN": cfg.token}
    # Its stdin is ours: when this process ends, however it ends, the forward ends too.
    proc = await asyncio.create_subprocess_exec(
        cfg.pipe, "forward", "--device", device, "--target", target, "--until-stdin-closes",
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE, env=env)
    log: deque[str] = deque(maxlen=20)
    drained = held.keep(_drain(proc.stderr, log))
    try:
        line = (await proc.stdout.readline()).decode(errors="replace").split()
        if line[:1] != ["ready"]:
            await drained
            raise ConnectionError(log[-1] if log else f"the pipe to {device} ended")
        host, port = line[1].rsplit(":", 1)
        return proc, host, int(port)
    except BaseException:
        # Also when this call is cancelled or times out: the forward must not outlive it.
        end(proc, held)
        raise


def end(proc: asyncio.subprocess.Process, held: Held) -> asyncio.Task[None]:
    """Ends a forward by closing its stdin, so that it tells the PC. A killed one cannot: the PC
    keeps its session, and what runs in it, until the path has been silent for about 30 s."""
    proc.stdin.close()
    return held.keep(_ended(proc))


async def _ended(proc: asyncio.subprocess.Process) -> None:
    try:
        await asyncio.wait_for(proc.wait(), ENDING_SECONDS)
    except TimeoutError:
        proc.kill()
        await proc.wait()


async def _drain(stream: asyncio.StreamReader, log: deque[str]) -> None:
    """Keeps the forward's log flowing (a full pipe would stall it), its last lines kept."""
    while line := await stream.readline():
        log.append(line.decode(errors="replace").strip())
