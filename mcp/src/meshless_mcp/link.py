"""One SSH connection per PC, through a `MeshLess-pipe forward` this process starts and owns.

Every call to a PC shares its connection: SSH carries each command on a channel of its own, so
calls run side by side. A connection is made on first use and dropped as soon as either the
forward or SSH ends; the next call makes a new one.
"""

import asyncio
from collections.abc import Awaitable, Callable

import asyncssh

from . import forward
from .config import config
from .held import Held

SSH_USER = "MeshLess"  # any name works: the SSH server inside MeshLess-pipe checks only the key
# How long the PC's SSH server may take to let this side in. It takes well under a second.
SIGN_IN_SECONDS = 40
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
            self._conn = await self._open()
            return self._conn
        finally:
            self._opening = None

    async def _open(self) -> asyncssh.SSHClientConnection:
        proc, host, port = await forward.start(self.device, "ssh", self._held)
        try:
            # The pipe already proved it reached this PC (the hub vouches for both ends), so the
            # SSH host key adds nothing and PCs need no known_hosts entry.
            # An SSH agent's keys come first in asyncssh, so it may sign with this one only: a sign-in
            # always means that the PC lets the configured key in.
            key = asyncssh.read_private_key(str(config().key))
            conn = await asyncssh.connect(host, port, username=SSH_USER, known_hosts=None,
                                          client_keys=[key], agent_identities=[key], keepalive_interval=30,
                                          login_timeout=SIGN_IN_SECONDS)
        except BaseException:  # also a cancel, as in forward.start
            forward.end(proc, self._held)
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
        try:
            await asyncio.wait(ends, return_when=asyncio.FIRST_COMPLETED)
        finally:  # also when the loop ends with the connection open
            self.forget(conn)
            conn.close()
            # Its pipes close with it, before the loop that owns them.
            await asyncio.wait([forward.end(proc, self._held), *ends])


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
