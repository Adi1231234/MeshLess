"""One SSH connection per PC, through a `MeshLess-pipe forward` this process starts and owns.

Every call to a PC shares its connection: SSH carries each command on a channel of its own, so
calls run side by side. A connection is made on first use and dropped as soon as either the
forward or SSH ends; the next call makes a new one.
"""

import asyncio
import os
from collections import deque
from collections.abc import Awaitable, Callable

import asyncssh

from .config import config
from .held import Held

SSH_USER = "MeshLess"  # any name works: the SSH server inside MeshLess-pipe checks only the key
# The most a new connection may take: the hub calls the forward makes, its own shorter limit to
# find a path (docs/protocol.md, Signaling), and SSH sign-in, which takes well under a second.
CONNECT_SECONDS = 40
asyncssh.set_log_level("WARNING")  # its INFO logs every channel, and every command is one


class Link:
    def __init__(self, device: str):
        self.device = device
        self._conn: asyncssh.SSHClientConnection | None = None
        self._opening: asyncio.Task | None = None
        self._held = Held()

    async def connection(self) -> asyncssh.SSHClientConnection:
        """The connection, made on first use. Calls that come while it is being made share that
        one attempt and its failure: made one after another, 10 calls to a PC out of reach took
        10 attempts (measured). A call cancelled meanwhile leaves the attempt to the others."""
        if self._conn is not None:
            return self._conn
        if self._opening is None:
            self._opening = self._held.keep(self._connect())
        return await asyncio.shield(self._opening)

    async def _connect(self) -> asyncssh.SSHClientConnection:
        try:
            self._conn = await asyncio.wait_for(self._open(), CONNECT_SECONDS)
            return self._conn
        finally:
            self._opening = None

    async def _open(self) -> asyncssh.SSHClientConnection:
        cfg = config()
        env = os.environ | {"MESHLESS_HUB": cfg.hub, "MESHLESS_TOKEN": cfg.token}
        # Its stdin is ours: when this process ends, however it ends, the forward ends too.
        proc = await asyncio.create_subprocess_exec(
            cfg.pipe, "forward", "--device", self.device, "--target", "ssh", "--until-stdin-closes",
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE, env=env)
        log: deque[str] = deque(maxlen=20)
        drained = self._held.keep(_drain(proc.stderr, log))
        try:
            line = (await proc.stdout.readline()).decode(errors="replace").split()
            if line[:1] != ["ready"]:
                await drained
                raise ConnectionError(log[-1] if log else f"the pipe to {self.device} ended")
            host, port = line[1].rsplit(":", 1)
            # The pipe already proved it reached this PC (the hub vouches for both ends), so the
            # SSH host key adds nothing and PCs need no known_hosts entry.
            conn = await asyncssh.connect(host, int(port), username=SSH_USER, known_hosts=None,
                                          client_keys=[str(cfg.key)], keepalive_interval=30)
        except BaseException:
            # Also when this call is cancelled or times out: the forward must not outlive it.
            if proc.returncode is None:
                proc.kill()
            self._held.keep(proc.wait())
            raise
        self._held.keep(self._end_together(conn, proc))
        return conn

    def forget(self, conn: asyncssh.SSHClientConnection) -> None:
        """Stops handing out `conn`, found closed, even before its ending is noticed below."""
        if self._conn is conn:
            self._conn = None

    async def close(self) -> None:
        """Ends the connection and the forward, and waits until both are gone."""
        if self._opening is not None:
            self._opening.cancel()
        if self._conn is not None:
            self._conn.close()
        await self._held.all_ended()

    async def _end_together(self, conn: asyncssh.SSHClientConnection,
                            proc: asyncio.subprocess.Process) -> None:
        ends = [asyncio.create_task(conn.wait_closed()), asyncio.create_task(proc.wait())]
        _, pending = await asyncio.wait(ends, return_when=asyncio.FIRST_COMPLETED)
        if self._conn is conn:
            self._conn = None
        conn.close()
        if proc.returncode is None:
            proc.kill()
        await asyncio.gather(*pending)  # its pipes close with it, before the loop that owns them


async def _drain(stream: asyncio.StreamReader, log: deque[str]) -> None:
    """Keeps the forward's log flowing (a full pipe would stall it), its last lines kept."""
    while line := await stream.readline():
        log.append(line.decode(errors="replace").strip())


_links: dict[str, Link] = {}


def _link(device: str) -> Link:
    if device not in _links:
        _links[device] = Link(device)
    return _links[device]


async def channel[T](device: str, opening: Callable[[asyncssh.SSHClientConnection], Awaitable[T]]) -> T:
    """`opening` (a command's process, an SFTP session) on the connection to `device`.

    A PC that lost power or its network could not say it was going, so its connection looks
    alive until the path has been silent for a while. When that connection turns out closed
    while the channel opens, nothing ran on the PC: a new connection gets one more try."""
    link = _link(device)
    conn = await link.connection()
    try:
        return await opening(conn)
    except (asyncssh.ChannelOpenError, asyncssh.ConnectionLost):
        if not conn.is_closed():
            raise
        link.forget(conn)
    return await opening(await link.connection())


async def server_version(device: str) -> str:
    """The version line the SSH server on `device` sent, such as "SSH-2.0-MeshLess-pipe_0.8.4"."""
    conn = await _link(device).connection()
    return conn.get_extra_info("server_version")


async def close_all() -> None:
    """Every connection and forward ended, before the event loop closes."""
    await asyncio.gather(*(link.close() for link in _links.values()))
