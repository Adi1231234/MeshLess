"""Signing in to a PC: with which key, and for how long. The forward is a program that does nothing,
and the port it is said to listen on belongs to a server here."""

import asyncio
import sys

import asyncssh
import pytest

from meshless_mcp import link
from meshless_mcp.config import Config


def forward_to(monkeypatch, key, port):
    """A Link whose forward leads to `port` here, and that signs in with the key file `key`."""
    async def start(*_):
        program = await asyncio.create_subprocess_exec(sys.executable, "-c", "input()", stdin=asyncio.subprocess.PIPE)
        return program, "127.0.0.1", port
    monkeypatch.setattr(link.forward, "start", start)
    monkeypatch.setattr(link, "config", lambda: Config("https://hub.example", "token", key, "pipe"))
    return link.Link("pc-1")


def test_only_the_configured_key_signs_in_whatever_an_ssh_agent_holds(monkeypatch, tmp_path):
    """asyncssh offers an agent's keys first, and on Windows finds an agent with nothing configured:
    a sign-in with a key of the agent's would say nothing about the configured one."""
    ours, agents = (asyncssh.generate_private_key("ssh-ed25519") for _ in range(2))
    ours.write_private_key(tmp_path / "key")
    offered = set()

    class Server(asyncssh.SSHServer):
        def public_key_auth_supported(self):
            return True

        def validate_public_key(self, _username, key):
            offered.add(key.public_data)
            return True

    async def get_keys(_agent, identities=None):
        return [pair for pair in asyncssh.load_keypairs(agents)
                if not identities or pair.public_data in identities]

    async def sign_in():
        host_key = asyncssh.generate_private_key("ssh-ed25519")
        async with asyncssh.listen("127.0.0.1", 0, server_factory=Server, server_host_keys=[host_key]) as server:
            pc = forward_to(monkeypatch, tmp_path / "key", server.get_port())
            await pc.connection()
            await pc.close()

    monkeypatch.setattr("asyncssh.connection.SSHAgentClient.get_keys", get_keys)
    asyncio.run(asyncio.wait_for(sign_in(), 30))
    assert offered == {ours.public_data}


def test_a_pc_whose_ssh_server_stays_silent_is_given_up_with_the_reason(monkeypatch, tmp_path):
    asyncssh.generate_private_key("ssh-ed25519").write_private_key(tmp_path / "key")
    monkeypatch.setattr(link, "SIGN_IN_SECONDS", 0.5)

    async def sign_in():
        async def silent(reader, writer):
            await reader.read()
            writer.close()
        async with await asyncio.start_server(silent, "127.0.0.1", 0) as server:
            pc = forward_to(monkeypatch, tmp_path / "key", server.sockets[0].getsockname()[1])
            with pytest.raises(asyncssh.ConnectionLost, match=r"^Login timeout expired$"):
                await pc.connection()
            await pc.close()

    asyncio.run(asyncio.wait_for(sign_in(), 30))
