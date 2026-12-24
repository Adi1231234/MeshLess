"""Which key a connection signs in with, against an SSH server here that takes any."""

import asyncio
import sys

import asyncssh

from meshless_mcp import link
from meshless_mcp.config import Config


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
            async def start(*_):
                program = await asyncio.create_subprocess_exec(
                    sys.executable, "-c", "input()", stdin=asyncio.subprocess.PIPE)
                return program, "127.0.0.1", server.get_port()
            monkeypatch.setattr(link.forward, "start", start)
            pc = link.Link("pc-1")
            await pc.connection()
            await pc.close()

    monkeypatch.setattr(link, "config", lambda: Config("https://hub.example", "token", tmp_path / "key", "pipe"))
    monkeypatch.setattr("asyncssh.connection.SSHAgentClient.get_keys", get_keys)
    asyncio.run(asyncio.wait_for(sign_in(), 30))
    assert offered == {ours.public_data}
