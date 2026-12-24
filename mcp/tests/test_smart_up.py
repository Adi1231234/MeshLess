"""An upload of a file of SMART_BYTES or more (up.py): skipped when the PC holds it already,
packed when that saves much, and going on from the part a cut try left."""

import asyncio
import os

import asyncssh
import pytest
from fake_pc import acting
from fake_sftp import FakeSFTP, reach

from meshless_mcp.transfer import SUFFIX, moving, pump

TEXT = os.urandom(2 << 20).hex().encode()  # 4 MiB that packs to about a half
NOISE = os.urandom(3 << 20)  # does not pack


@pytest.fixture(autouse=True)
def _small_chunks(monkeypatch):
    monkeypatch.setattr(pump, "CHUNK", 64 << 10)


def _upload(tmp_path, monkeypatch, sftp, data: bytes) -> tuple[str, list[str]]:
    (tmp_path / "f.bin").write_bytes(data)
    ops = acting(monkeypatch, sftp)
    reach(monkeypatch, moving, sftp)
    moved = asyncio.run(moving.upload("pc-1", str(tmp_path / "f.bin"), r"C:\to\f.bin"))
    return moved.how, ops


def test_a_file_that_packs_well_crosses_packed(tmp_path, monkeypatch):
    sftp = FakeSFTP(folders={"/C:", "/C:/to"})
    how, ops = _upload(tmp_path, monkeypatch, sftp, TEXT)
    assert how.startswith(f"{len(TEXT):,} bytes, packed to ") and ops == ["unpack"]
    assert sftp.files == {"/C:/to/f.bin": TEXT}
    assert sftp.moved < len(TEXT) * 0.6


def test_a_file_that_does_not_pack_crosses_as_it_is(tmp_path, monkeypatch):
    sftp = FakeSFTP(folders={"/C:", "/C:/to"})
    how, ops = _upload(tmp_path, monkeypatch, sftp, NOISE)
    assert (how, ops) == (f"{len(NOISE):,} bytes", [])
    assert sftp.files == {"/C:/to/f.bin": NOISE}


def test_a_file_the_pc_holds_already_does_not_cross(tmp_path, monkeypatch):
    sftp = FakeSFTP(folders={"/C:", "/C:/to"}, files={"/C:/to/f.bin": NOISE})
    how, ops = _upload(tmp_path, monkeypatch, sftp, NOISE)
    assert (how, ops, sftp.moved) == ("already there, unchanged", ["check"], 0)


def test_a_changed_file_of_the_same_size_crosses(tmp_path, monkeypatch):
    sftp = FakeSFTP(folders={"/C:", "/C:/to"}, files={"/C:/to/f.bin": bytes(len(NOISE))})
    how, _ = _upload(tmp_path, monkeypatch, sftp, NOISE)
    assert how == f"{len(NOISE):,} bytes" and sftp.files == {"/C:/to/f.bin": NOISE}


@pytest.mark.parametrize("data", [NOISE, TEXT], ids=["as-is", "packed"])
def test_a_cut_upload_keeps_its_part_and_the_next_goes_on(tmp_path, monkeypatch, data):
    sftp = FakeSFTP(folders={"/C:", "/C:/to"}, files={"/C:/to/f.bin": b"old"}, lose_at=4 * pump.CHUNK)
    with pytest.raises(asyncssh.ConnectionLost):
        _upload(tmp_path, monkeypatch, sftp, data)
    assert sftp.files["/C:/to/f.bin"] == b"old" and len(sftp.files) == 2
    sftp.lose_at, sftp.moved = None, 0
    how, _ = _upload(tmp_path, monkeypatch, sftp, data)
    assert f"went on from byte {3 * pump.CHUNK:,} of a cut try" in how
    assert sftp.files == {"/C:/to/f.bin": data}


def test_a_part_whose_start_differs_is_written_again_from_byte_0(tmp_path, monkeypatch):
    part = "/C:/to/f.bin" + SUFFIX
    sftp = FakeSFTP(folders={"/C:", "/C:/to"}, files={part: bytes(3 * pump.CHUNK)})
    how, _ = _upload(tmp_path, monkeypatch, sftp, NOISE)
    assert how == f"{len(NOISE):,} bytes" and sftp.moved == len(NOISE)
    assert sftp.files == {"/C:/to/f.bin": NOISE}
