"""A PC that refuses a command may say why and close the channel without waiting for input
(docs/protocol.md), so its close may come before the call has sent anything. The PC is an SSH
server here, and the call goes on only once the close came."""

import asyncio
import contextlib

import asyncssh
import pytest

from meshless_mcp import command, spare

WHY = "MeshLess: cannot run as the signed-in user: no one is signed in at this PC"


class Server(asyncssh.SSHServer):
    def begin_auth(self, _username):
        return False


def reply_of(monkeypatch, end) -> tuple[command.Reply, bool]:
    """The reply to a command from a PC that does `end` to its process at once, and whether the
    call holds that the command was sent."""
    async def call():
        host_key = asyncssh.generate_private_key("ssh-ed25519")
        async with (asyncssh.listen("127.0.0.1", 0, server_factory=Server, server_host_keys=[host_key],
                                    process_factory=end) as server,
                    asyncssh.connect("127.0.0.1", server.get_port(), known_hosts=None, config=None,
                                     username="pc", client_keys=None, agent_path=None) as conn):
            async def channel(_device, open_):
                proc = await open_(conn)
                with contextlib.suppress(asyncssh.Error):
                    await proc.wait_closed()
                return proc
            monkeypatch.setattr(spare, "channel", channel)
            claim = spare.Claim("pc-1", show="whoami")  # starts none ahead
            return await command.send(claim, "whoami", 20, on_sent=lambda: pytest.fail("sent")), claim.sent
    return asyncio.run(asyncio.wait_for(call(), 30))


def test_a_refusal_that_comes_before_the_command_is_sent_is_told_in_the_pcs_words(monkeypatch):
    def refuse(process):
        process.stderr.write(WHY)
        process.exit(127)
    assert reply_of(monkeypatch, refuse) == ({"complete": True, "result": WHY, "exit_code": 127}, False)


@pytest.mark.parametrize("end", [lambda process: process.close(), lambda process: process.exit(0)])
def test_a_channel_that_ends_before_the_command_is_sent_says_it_never_ran(end, monkeypatch):
    reply, sent = reply_of(monkeypatch, end)
    assert not reply["complete"] and not sent
    assert reply["result"] == "could not reach pc-1: its channel ended before the command was sent"
