"""Typing into a PC's terminal, against a server here that stands in for its PowerShell."""

import asyncio

import pytest
import terminal
from stand_in import against


def type_into(monkeypatch, *shown: bytes, hangs: bool = False) -> tuple[list[bytes], bytes]:
    """What reached a terminal that shows `shown` when "Get-Date" is typed into it, and what came back."""
    got = []

    async def serve(reader, writer):
        got.append(await reader.read(65536))
        for part in shown:
            writer.write(part)
            await writer.drain()
            await asyncio.sleep(0.05)
        if hangs:
            await reader.read()  # until the caller hangs up
        writer.close()

    back = []

    async def typed():
        back.append(await terminal.typed("pc-1", "Get-Date"))

    against(monkeypatch, "shell", serve, typed)
    return got, back[0]


def test_a_line_is_typed_as_one_message_and_done_once_its_mark_shows(monkeypatch):
    got, back = type_into(monkeypatch, b"PS> Get-Date\r\nMeshLess-", b"typed\r\n", hangs=True)
    assert got == [b"0Get-Date; if ($?) { 'MeshLess-' + 'typed' }\r"]
    assert back == b"PS> Get-Date\r\nMeshLess-typed\r\n"


def test_the_echo_of_the_line_is_not_taken_for_its_end(monkeypatch):
    monkeypatch.setattr(terminal, "ANSWER_SECONDS", 0.3)
    with pytest.raises(ConnectionError, match=r"did not run in the terminal, which shows .*typed"):
        type_into(monkeypatch, b"PS> Get-Date; if ($?) { 'MeshLess-' + 'typed' }\r\nerror", hangs=True)


def test_a_terminal_that_closes_first_is_an_error(monkeypatch):
    with pytest.raises(ConnectionError, match="closed before the line ran"):
        type_into(monkeypatch, b"PS>")
