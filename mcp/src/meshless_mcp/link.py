"""One SSH connection per PC, through a `MeshLess-pipe forward` this process starts and owns.

Every call to a PC shares its connection: SSH carries each command on a channel of its own, so
calls run side by side. A connection is made on first use and dropped as soon as either the
forward or SSH ends; the next call makes a new one.
"""

import asyncio
import math
from collections.abc import Awaitable, Callable

import asyncssh

from . import forward
from .config import config
from .kept import Kept, PerDevice

SSH_USER = "MeshLess"  # any name works: the SSH server inside MeshLess-pipe checks only the key
# How long the PC's SSH server may take to let this side in. It takes well under a second.
SIGN_IN_SECONDS = 40
HEARD_SECONDS = 5  # a PC heard from this lately is not asked whether it is still there
# How long that answer may take. A path gone silent ends by itself in about 30 s, a bad one may recover.
ANSWER_SECONDS = 40
asyncssh.set_log_level("WARNING")  # its INFO logs every channel, and every command is one


class Link(Kept[asyncssh.SSHClientConnection]):
    heard = -math.inf  # when the PC last answered over its connection (the event loop's time)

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

    def _end(self, conn: asyncssh.SSHClientConnection) -> None:
        conn.close()  # and the forward with it (`_end_together`)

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


_links = PerDevice(Link)


def connected(device: str) -> bool:
    """Whether a connection to `device` is open, as far as this side knows."""
    return device in _links and _links[device].open


async def channel[T](device: str, opening: Callable[[asyncssh.SSHClientConnection], Awaitable[T]]) -> T:
    """`opening` (a command's process, an SFTP session) on the connection to `device`.

    A PC that lost power or its network could not say it was going, so its connection looks
    alive until the path has been silent for a while. When that connection turns out closed
    while the channel opens, nothing ran on the PC: a new connection gets one more try."""
    link = _links[device]
    conn = await link.connection()
    try:
        opened = await opening(conn)
    except (asyncssh.ChannelOpenError, asyncssh.ConnectionLost):
        if not conn.is_closed():
            raise
        link.forget(conn)
        opened = await opening(await link.connection())
    link.heard = asyncio.get_running_loop().time()
    return opened


async def settled(device: str) -> None:
    """Returns once `device` answered over its connection, or that connection ended and closed its
    channels. For a call about to use a channel opened a while ago: what is written to a path gone
    silent is only known to be lost, or not, once nothing can be done about it."""
    link = _links[device]
    if asyncio.get_running_loop().time() - link.heard < HEARD_SECONDS:
        return
    conn = await link.connection()
    try:
        async with asyncio.timeout(ANSWER_SECONDS):
            await conn.open_connection("", 0)  # the PC serves only sessions: its refusal is the answer
    except TimeoutError:
        raise TimeoutError(f"it did not answer within {ANSWER_SECONDS} s, so nothing was sent") from None
    except (asyncssh.ChannelOpenError, asyncssh.ConnectionLost):
        if not conn.is_closed():
            link.heard = asyncio.get_running_loop().time()


async def server_version(device: str) -> str:
    """The version line the SSH server on `device` sent, such as "SSH-2.0-MeshLess-pipe_0.8.4"."""
    conn = await _links[device].connection()
    return conn.get_extra_info("server_version")


async def close_all() -> None:
    """Every connection and forward ended, before the event loop closes."""
    await _links.close_all()
