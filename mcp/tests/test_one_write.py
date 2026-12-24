"""A file that fits in one write is sent as open, then write and close together (replace.py),
and still replaces its target only when the PC said both went well."""

import asyncio

import asyncssh
import pytest
from fake_sftp import FakeSFTP, reach

from meshless_mcp.transfer import SUFFIX, moving


def _upload(tmp_path, monkeypatch, sftp, data: bytes) -> None:
    (tmp_path / "f.bin").write_bytes(data)
    reach(monkeypatch, moving, sftp)
    asyncio.run(moving.upload("pc-1", str(tmp_path / "f.bin"), r"C:\to\f.bin"))


def test_write_and_close_go_out_before_either_is_answered(tmp_path, monkeypatch):
    sftp = FakeSFTP(folders={"/C:/to"}, files={"/C:/to/f.bin": b"old"})
    _upload(tmp_path, monkeypatch, sftp, b"new")
    assert sftp.files == {"/C:/to/f.bin": b"new"}
    steps = [c[0] for c in sftp.calls]
    assert steps == ["open", "write", "close", "write answered", "close answered", "posix_rename"]
    assert sftp.calls[0][1].endswith(SUFFIX)


def test_a_file_longer_than_one_write_is_put(tmp_path, monkeypatch):
    sftp = FakeSFTP(folders={"/C:/to"})
    _upload(tmp_path, monkeypatch, sftp, b"longer than eight")
    assert sftp.files == {"/C:/to/f.bin": b"longer than eight"}
    assert "open" not in [c[0] for c in sftp.calls]


@pytest.mark.parametrize("failing", ["write", "close"])
def test_a_failed_write_or_close_keeps_the_old_file(tmp_path, monkeypatch, failing):
    sftp = FakeSFTP(folders={"/C:/to"}, files={"/C:/to/f.bin": b"old"})
    sftp.failing = failing
    with pytest.raises(asyncssh.SFTPFailure, match=f"{failing} failed"):
        _upload(tmp_path, monkeypatch, sftp, b"new")
    assert sftp.files == {"/C:/to/f.bin": b"old"}
    assert "posix_rename" not in [c[0] for c in sftp.calls]
