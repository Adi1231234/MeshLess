"""A file is replaced only once all of it arrived: replace.py, and files.py cleaning up after a
cut upload, against an in-memory SFTP client."""

import asyncio

import anyio
import asyncssh
import pytest
from fake_sftp import FakeSFTP, reach

from meshless_mcp import cancel
from meshless_mcp.transfer import SUFFIX, moving, part_name, replace


def _parts(names) -> list[str]:
    return [n for n in names if n.endswith(SUFFIX)]


def test_part_name_is_beside_its_target_and_the_same_each_try():
    assert part_name("/C:/a/f.bin") == "/C:/a/f.bin" + SUFFIX == part_name("/C:/a/f.bin")


def test_upload_renames_the_complete_part_over_the_target(tmp_path, monkeypatch):
    (tmp_path / "f.bin").write_bytes(b"new")
    sftp = FakeSFTP(folders={"/C:/to"}, files={"/C:/to/f.bin": b"old"})
    reach(monkeypatch, moving, sftp)
    asyncio.run(moving.upload("pc-1", str(tmp_path / "f.bin"), r"C:\to\f.bin"))
    assert sftp.files == {"/C:/to/f.bin": b"new"}
    (rename,) = [c for c in sftp.calls if c[0] == "posix_rename"]
    assert _parts([rename[1]]) and rename[2] == "/C:/to/f.bin"


def test_a_cancelled_upload_keeps_the_old_file_and_removes_its_part(tmp_path, monkeypatch):
    """Cancelled the way mcp cancels a call: an anyio scope that cancels at every await."""
    (tmp_path / "f.bin").write_bytes(b"new and long")
    sftp = FakeSFTP(folders={"/C:/to"}, files={"/C:/to/f.bin": b"old"}, cut_after=3)
    reach(monkeypatch, moving, sftp)

    async def call():
        async with anyio.create_task_group() as group:
            async def cancel_midway():
                await sftp.writing.wait()
                group.cancel_scope.cancel()
            group.start_soon(cancel_midway)
            await moving.upload("pc-1", str(tmp_path / "f.bin"), r"C:\to\f.bin")

    asyncio.run(call())
    assert sftp.files == {"/C:/to/f.bin": b"old"}
    assert _parts(c[1] for c in sftp.calls if c[0] == "remove")


def test_a_failed_folder_upload_removes_every_part_it_left(tmp_path, monkeypatch):
    for name in "abc":
        (tmp_path / name).write_text(name)
    sftp = FakeSFTP(folders={"/C:/to"}, files={"/C:/to/a": b"old"})

    async def refuse(old, new):
        raise asyncssh.SFTPPermissionDenied(f"{old} -> {new}")
    sftp.posix_rename = refuse
    reach(monkeypatch, moving, sftp)
    with pytest.raises(asyncssh.SFTPPermissionDenied):
        asyncio.run(moving.upload("pc-1", str(tmp_path), r"C:\to"))
    assert sftp.files == {"/C:/to/a": b"old"}


def test_download_replaces_the_local_file_only_when_complete(tmp_path):
    sftp = FakeSFTP(files={"/C:/f.bin": b"new"})
    target = tmp_path / "f.bin"
    target.write_bytes(b"old")
    with pytest.raises(asyncssh.SFTPNoSuchFile):
        asyncio.run(replace.Mover("pc-1", sftp).get("/C:/missing.bin", target, 3))
    assert target.read_bytes() == b"old"
    asyncio.run(replace.Mover("pc-1", sftp).get("/C:/f.bin", target, 3))
    assert target.read_bytes() == b"new"
    assert [p.name for p in tmp_path.iterdir()] == ["f.bin"]


def test_a_failed_download_leaves_no_part(tmp_path):
    sftp = FakeSFTP(files={"/C:/f.bin": b"new"})

    async def fail_midway(_remote, local):
        (tmp_path / local).write_bytes(b"ne")
        raise asyncssh.ConnectionLost("cut")
    sftp.get = fail_midway
    with pytest.raises(asyncssh.ConnectionLost):
        asyncio.run(replace.Mover("pc-1", sftp).get("/C:/f.bin", tmp_path / "f.bin", 3))
    assert list(tmp_path.iterdir()) == []


def test_once_lets_cancelled_work_finish_its_cleanup():
    cleaned = []

    async def work():
        try:
            await asyncio.Event().wait()
        finally:
            for _ in range(3):  # each await would be cancelled again inside an anyio scope
                await asyncio.sleep(0)
            cleaned.append(True)

    async def call():
        with anyio.move_on_after(0.01):
            await cancel.once(work())

    asyncio.run(call())
    assert cleaned == [True]


def test_a_file_uploaded_to_a_folder_lands_inside_it(tmp_path, monkeypatch):
    (tmp_path / "f.bin").write_bytes(b"new")
    sftp = FakeSFTP(folders={"/C:", "/C:/to"})
    reach(monkeypatch, moving, sftp)
    asyncio.run(moving.upload("pc-1", str(tmp_path / "f.bin"), r"C:\to"))
    asyncio.run(moving.upload("pc-1", str(tmp_path / "f.bin"), r"C:\to\new\g.bin"))
    asyncio.run(moving.upload("pc-1", str(tmp_path / "f.bin"), "C:\\to\\made\\"))
    assert sftp.files == {"/C:/to/f.bin": b"new", "/C:/to/new/g.bin": b"new", "/C:/to/made/f.bin": b"new"}
