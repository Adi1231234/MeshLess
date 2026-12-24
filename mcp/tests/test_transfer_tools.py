"""upload_file and download_file as the model calls them, against an in-memory SFTP client: the
path they report, and a connection lost midway."""

import asyncio

import pytest
from fake_sftp import FakeSFTP, reach
from mcp.client.client import Client

from meshless_mcp import tools  # noqa: F401  importing registers the tools
from meshless_mcp.app import mcp
from meshless_mcp.transfer import moving

pytestmark = pytest.mark.usefixtures("line")


def _call(tool: str, **arguments) -> tuple[bool, str]:
    async def call():
        async with Client(mcp) as client:
            return await client.call_tool(tool, {"device": "pc-1", "lock": "shared", **arguments})
    result = asyncio.run(call())
    return result.is_error, result.content[0].text


def test_a_file_uploaded_into_a_folder_is_reported_where_it_landed(tmp_path, monkeypatch):
    (tmp_path / "f.bin").write_bytes(b"new")
    reach(monkeypatch, moving, FakeSFTP(folders={"/C:", "/C:/to"}))
    failed, text = _call("upload_file", local_path=str(tmp_path / "f.bin"), remote_path=r"C:\to")
    assert not failed
    assert text.endswith(r"-> pc-1:C:\to\f.bin (3 bytes); meanwhile on the PC: run_command on pc-1")


def test_a_file_downloaded_into_a_folder_is_reported_where_it_landed(tmp_path, monkeypatch):
    reach(monkeypatch, moving, FakeSFTP(files={"/C:/from/f.bin": b"new"}))
    failed, text = _call("download_file", remote_path=r"C:\from\f.bin", local_path=str(tmp_path))
    assert not failed
    assert text.endswith(f"-> {tmp_path / 'f.bin'} (3 bytes); meanwhile on the PC: run_command on pc-1")


def _cut(conn):
    """What a restarted service does to a transfer: the connection closes, and the pending SFTP
    request fails with the socket's error."""
    async def fail(*_, **__):
        conn.closed = True
        raise OSError(22, "The specified network name is no longer available", None, 64)
    return fail


def test_a_cut_upload_says_the_connection_was_lost_and_the_target_is_whole(tmp_path, monkeypatch):
    (tmp_path / "f.bin").write_bytes(b"new")
    sftp = FakeSFTP(folders={"/C:", "/C:/to"}, files={"/C:/to/f.bin": b"old"})
    sftp.put = sftp.open = _cut(reach(monkeypatch, moving, sftp))  # however the file is sent
    failed, text = _call("upload_file", local_path=str(tmp_path / "f.bin"), remote_path=r"C:\to\f.bin")
    assert failed
    assert "The connection to pc-1 was lost before the upload ended" in text
    assert "No file on it was left half-written" in text
    assert sftp.files == {"/C:/to/f.bin": b"old"}


def test_a_cut_download_says_the_connection_was_lost(tmp_path, monkeypatch):
    sftp = FakeSFTP(folders={"/C:/from"}, files={"/C:/from/f.bin": b"new"})
    sftp.get = _cut(reach(monkeypatch, moving, sftp))
    failed, text = _call("download_file", remote_path=r"C:\from", local_path=str(tmp_path / "to"))
    assert failed
    assert "The connection to pc-1 was lost before the download ended" in text
    assert "No file here was left half-written" in text


def test_a_failure_on_a_connection_still_open_is_told_as_it_is(tmp_path, monkeypatch):
    sftp = FakeSFTP(files={"/C:/from/f.bin": b"new"})
    reach(monkeypatch, moving, sftp)

    async def refuse(*_):
        raise PermissionError(13, "Access is denied")
    sftp.get = refuse
    failed, text = _call("download_file", remote_path=r"C:\from\f.bin", local_path=str(tmp_path / "f.bin"))
    assert failed
    assert "Access is denied" in text and "lost" not in text


def test_a_download_makes_the_missing_folders_it_lands_in(tmp_path, monkeypatch):
    reach(monkeypatch, moving, FakeSFTP(files={"/C:/from/f.bin": b"new"}))
    failed, _ = _call("download_file", remote_path=r"C:\from\f.bin", local_path=str(tmp_path / "a" / "b" / "f.bin"))
    assert not failed and (tmp_path / "a" / "b" / "f.bin").read_bytes() == b"new"


def test_a_download_of_a_missing_file_makes_no_folders(tmp_path, monkeypatch):
    reach(monkeypatch, moving, FakeSFTP())
    failed, _ = _call("download_file", remote_path=r"C:\from\f.bin", local_path=str(tmp_path / "a" / "f.bin"))
    assert failed and not any(tmp_path.iterdir())


def test_a_download_from_a_pc_out_of_reach_makes_no_folders(tmp_path, monkeypatch):
    async def unreachable(*_):
        raise ConnectionError("pc-1 is offline")
    monkeypatch.setattr(moving, "channel", unreachable)
    failed, _ = _call("download_file", remote_path=r"C:\from\f.bin", local_path=str(tmp_path / "a" / "f.bin"))
    assert failed and not any(tmp_path.iterdir())
