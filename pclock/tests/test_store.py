"""The shared file: another version's, and one that lost power in the middle of a commit."""

import sqlite3
from pathlib import Path

import pytest
from processes import Call, other, pc, said

from pc_lock import Refused, look, using
from pc_lock.store import opened, path

pytestmark = pytest.mark.anyio

PAGE = 4096
NAMES = [("test", str(device), "a", "x" * 500) for device in range(3000)]


async def test_a_file_of_a_newer_version_is_refused_and_left_as_it_is():
    look.lines()
    db = sqlite3.connect(path())
    db.execute("pragma user_version = 2")
    db.close()
    before = path().read_bytes()
    with pytest.raises(Refused, match="older than its lock file"):
        async with using("test", [pc("a")], "alone", "a call"):
            pass
    with pytest.raises(Refused, match="Restart this server"):
        look.lines()
    assert path().read_bytes() == before


def test_a_transaction_that_fails_leaves_nothing():
    with pytest.raises(ZeroDivisionError), opened(write=True) as db:
        db.executemany("insert into names values (?, ?, ?, ?)", NAMES)
        raise ZeroDivisionError
    assert names() == []


@pytest.mark.parametrize("lost", ["nothing", "a page half written", "the end of the journal"])
async def test_a_power_cut_in_a_commit_leaves_the_file_as_it_was(lost):
    with opened(write=True) as db:
        db.executemany("insert into names values (?, ?, ?, ?)", NAMES)
    before = path().read_bytes()
    with other("half") as process:
        assert await said(process) == "half"
    after = path().read_bytes()
    changed = [at for at in range(PAGE, len(before), PAGE) if before[at : at + PAGE] != after[at : at + PAGE]]
    assert len(changed) > 100  # the new names are in the file already
    if lost == "a page half written":
        path().write_bytes(after[: changed[50]] + b"\xff" * PAGE + after[changed[50] + PAGE :])
    elif lost == "the end of the journal":  # the file itself is written only once the journal is on the disk
        path().write_bytes(before)
        cut_in_half(Path(f"{path()}-journal"))
    assert names() == sorted(NAMES)
    with opened() as db:
        assert db.execute("pragma integrity_check").fetchone()[0] == "ok"
    call = Call("a", "alone")
    await call.begins()
    await call.done()


def cut_in_half(file: Path) -> None:
    file.write_bytes(file.read_bytes()[: file.stat().st_size // 2])


def names() -> list[tuple]:
    with opened() as db:
        return sorted(tuple(row) for row in db.execute("select * from names"))
