"""Whether a PC is still there, asked before a command is sent over a connection left alone (link.py).
The SSH server is a real one; the path to it is cut without a word, as a lost network does."""

import asyncio

import asyncssh
import pytest

from meshless_mcp import link
from meshless_mcp.kept import PerDevice


class Path:
    """Between a client and the SSH server on `port`; once `silent`, nothing gets through."""

    def __init__(self, port: int):
        self._port, self.silent = port, False

    async def join(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        there, back = await asyncio.open_connection("127.0.0.1", self._port)
        await asyncio.gather(self._pass(reader, back), self._pass(there, writer), return_exceptions=True)

    async def _pass(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            while data := await reader.read(65536):
                if not self.silent:
                    writer.write(data)
        finally:
            writer.close()


@pytest.fixture
def during(monkeypatch):
    """Runs a test with a connection to "pc-1" through a Path."""
    async def go(test) -> None:
        key = asyncssh.generate_private_key("ssh-ed25519")
        pc = await asyncssh.listen("127.0.0.1", 0, server_factory=NoSignIn, server_host_keys=[key])
        path = Path(pc.get_port())
        joined = await asyncio.start_server(path.join, "127.0.0.1", 0)
        conn = await asyncssh.connect("127.0.0.1", joined.sockets[0].getsockname()[1], known_hosts=None, config=None)

        async def connection(_self) -> asyncssh.SSHClientConnection:
            return conn
        monkeypatch.setattr(link.Link, "connection", connection)
        monkeypatch.setattr(link, "_links", PerDevice(link.Link))
        try:
            await test(path, conn)
        finally:
            conn.abort()
            joined.close()
            pc.close()
    return lambda test: asyncio.run(asyncio.wait_for(go(test), 20))


class NoSignIn(asyncssh.SSHServer):
    def begin_auth(self, _username: str) -> bool:
        return False


def test_a_pc_that_answered_is_not_asked_again_soon(during):
    async def test(path, _conn):
        await link.settled("pc-1")
        path.silent = True
        await asyncio.wait_for(link.settled("pc-1"), 1)
    during(test)


def test_a_channel_opened_just_now_is_an_answer_too(during):
    async def test(path, _conn):
        async def opening(_conn):
            return "opened"
        assert await link.channel("pc-1", opening) == "opened"
        path.silent = True
        await asyncio.wait_for(link.settled("pc-1"), 1)
    during(test)


def test_a_silent_path_is_waited_for_until_its_connection_ends(during):
    async def test(path, conn):
        path.silent = True
        asking = asyncio.create_task(link.settled("pc-1"))
        await asyncio.sleep(0.1)
        assert not asking.done()
        conn.abort()  # as when the pipe gives the path up
        await asyncio.wait_for(asking, 1)
        assert link._links["pc-1"].heard < 0
    during(test)


def test_a_path_that_stays_silent_is_given_up_with_the_reason(during, monkeypatch):
    monkeypatch.setattr(link, "ANSWER_SECONDS", 0.1)

    async def test(path, conn):
        path.silent = True
        with pytest.raises(TimeoutError, match="nothing was sent"):
            await link.settled("pc-1")
        assert not conn.is_closed()  # others may still have a command running over it
    during(test)
