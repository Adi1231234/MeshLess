"""What agents see of `lock` in a server's tool list (arguments.py), and of a call's words (texts.py)."""

import pytest
from mcp.client import Client

from pc_lock import first_word, meanwhile
from pc_lock.arguments import Lock, LockServer


@pytest.mark.anyio
async def test_lock_is_listed_as_required_and_a_call_without_it_still_arrives():
    server = LockServer("test")

    @server.tool()
    async def run(device: str, lock: Lock = "") -> str:
        return f"{device} {lock!r}"

    @server.tool()
    async def plain(device: str = "a") -> str:
        return device

    async with Client(server) as client:
        listed = {tool.name: tool.input_schema for tool in (await client.list_tools()).tools}
        reply = await client.call_tool("run", {"device": "a"})
    assert listed["run"]["required"] == ["device", "lock"]
    assert "default" not in listed["run"]["properties"]["lock"]
    assert "required" not in listed["plain"]
    assert reply.content[0].text == "a ''"


@pytest.mark.parametrize(
    ("command", "word"),
    [("robocopy a b /p:secret", "robocopy"), (r'& "C:\Tools\a.exe" x', r"C:\Tools\a.exe"), ("", ""), ("'' ;", "")],
)
def test_others_see_only_the_first_word_of_a_command(command, word):
    assert first_word(command) == word


def test_what_others_did_meanwhile_ends_a_line():
    assert not meanwhile([])
    assert meanwhile(["h1: a", "b"]) == "; meanwhile on the PC: h1: a; b"
