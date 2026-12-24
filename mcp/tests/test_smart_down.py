"""A download of a file of SMART_BYTES or more (down.py): skipped when this machine holds it
already, packed on the PC when that saves much, and going on from the part a cut try left."""

import asyncio
import os

import asyncssh
import pytest
from fake_pc import CACHE, acting
from fake_sftp import FakeSFTP, reach

from meshless_mcp.transfer import SUFFIX, moving, pump

TEXT = os.urandom(2 << 20).hex().encode()  # 4 MiB that packs to about a half
NOISE = os.urandom(3 << 20)  # does not pack


@pytest.fixture(autouse=True)
def _small_chunks(monkeypatch):
    monkeypatch.setattr(pump, "CHUNK", 64 << 10)


def _download(tmp_path, monkeypatch, sftp) -> tuple[str, list[str]]:
    ops = acting(monkeypatch, sftp)
    reach(monkeypatch, moving, sftp)
    moved = asyncio.run(moving.download("pc-1", r"C:\from\f.bin", str(tmp_path / "f.bin")))
    return moved.how, ops


def test_a_file_that_packs_well_comes_packed(tmp_path, monkeypatch):
    sftp = FakeSFTP(files={"/C:/from/f.bin": TEXT})
    how, ops = _download(tmp_path, monkeypatch, sftp)
    assert how.startswith(f"{len(TEXT):,} bytes, packed to ") and ops == ["pack"]
    assert (tmp_path / "f.bin").read_bytes() == TEXT and sftp.moved < len(TEXT) * 0.6
    assert [p.name for p in tmp_path.iterdir()] == ["f.bin"]
    assert CACHE not in sftp.files


def test_a_file_that_does_not_pack_comes_as_it_is(tmp_path, monkeypatch):
    sftp = FakeSFTP(files={"/C:/from/f.bin": NOISE})
    how, _ = _download(tmp_path, monkeypatch, sftp)
    assert how == f"{len(NOISE):,} bytes" and (tmp_path / "f.bin").read_bytes() == NOISE


def test_a_file_held_here_already_does_not_come(tmp_path, monkeypatch):
    (tmp_path / "f.bin").write_bytes(NOISE)
    sftp = FakeSFTP(files={"/C:/from/f.bin": NOISE})
    how, ops = _download(tmp_path, monkeypatch, sftp)
    assert (how, ops, sftp.moved) == ("already there, unchanged", ["pack"], 0)


@pytest.mark.parametrize("data", [NOISE, TEXT], ids=["as-is", "packed"])
def test_a_cut_download_keeps_its_part_and_the_next_goes_on(tmp_path, monkeypatch, data):
    (tmp_path / "f.bin").write_bytes(b"old")
    sftp = FakeSFTP(files={"/C:/from/f.bin": data}, lose_at=4 * pump.CHUNK)
    with pytest.raises(asyncssh.ConnectionLost):
        _download(tmp_path, monkeypatch, sftp)
    assert (tmp_path / "f.bin").read_bytes() == b"old" and len(list(tmp_path.iterdir())) == 2
    sftp.lose_at = None
    how, _ = _download(tmp_path, monkeypatch, sftp)
    assert f"went on from byte {3 * pump.CHUNK:,} of a cut try" in how
    assert (tmp_path / "f.bin").read_bytes() == data
    assert [p.name for p in tmp_path.iterdir()] == ["f.bin"]


def test_a_part_whose_start_differs_is_fetched_again_from_byte_0(tmp_path, monkeypatch):
    (tmp_path / ("f.bin" + SUFFIX)).write_bytes(bytes(3 * pump.CHUNK))
    sftp = FakeSFTP(files={"/C:/from/f.bin": NOISE})
    how, _ = _download(tmp_path, monkeypatch, sftp)
    assert how == f"{len(NOISE):,} bytes" and sftp.moved == len(NOISE)
    assert (tmp_path / "f.bin").read_bytes() == NOISE
