"""upload() and download() wait for their turn on the PC, also for a script (transfer/files.py)."""

import asyncio

import pytest
from pc_lock import Refused

from meshless_mcp.transfer import moving
from meshless_mcp.transfer.files import download, upload
from meshless_mcp.transfer.moving import Moved


@pytest.fixture
def moved(monkeypatch):
    moved = []

    async def move(*args):
        moved.append(args)
        return Moved("there", "3 bytes")

    monkeypatch.setattr(moving, "upload", move)
    monkeypatch.setattr(moving, "download", move)
    return moved


def test_a_script_that_does_not_say_lock_moves_nothing(line, moved):
    for move in upload, download:
        with pytest.raises(TypeError, match="lock"):
            asyncio.run(move("pc-1", __file__, "x"))
        with pytest.raises(Refused, match='lock="shared"'):
            asyncio.run(move("pc-1", __file__, "x", lock=""))
    assert line.asked == [] and moved == []


def test_a_file_moves_in_its_turn_and_says_who_else_was_there(line, moved):
    assert asyncio.run(upload("pc-1", __file__, "up", lock="alone")).beside == ("run_command on pc-1",)
    assert asyncio.run(download("pc-1", "down", "here", lock="h1")).path == "there"
    assert line.asked == [("alone", "upload_file", None), ("h1", "download_file", None)]
    assert moved == [("pc-1", __file__, "up"), ("pc-1", "down", "here")]


def test_a_file_that_is_not_here_waits_for_no_turn(line, tmp_path):
    with pytest.raises(FileNotFoundError):
        asyncio.run(upload("pc-1", str(tmp_path / "none"), "x", lock="alone"))
    assert line.asked == []


def test_a_pc_out_of_reach_is_the_error(line, moved):
    line.away["pc-1"] = ConnectionError("could not reach pc-1: it is offline")
    with pytest.raises(ConnectionError, match="it is offline"):
        asyncio.run(download("pc-1", "down", "here", lock="shared"))
    assert moved == []
