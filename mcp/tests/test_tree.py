"""tree.py against an in-memory SFTP client: what is made and copied, in which order."""

import asyncio

import asyncssh
import pytest
from fake_sftp import FakeSFTP

from meshless_mcp.transfer import replace, tree


def test_put_makes_every_folder_parents_first_and_copies_every_file(tmp_path):
    (tmp_path / "a" / "b").mkdir(parents=True)
    (tmp_path / "empty").mkdir()
    (tmp_path / "one.txt").write_text("1")
    (tmp_path / "a" / "b" / "two.txt").write_text("2")
    sftp = FakeSFTP(folders={"/C:", "/C:/to"})
    (tmp_path / "cut.bin.meshless-part").write_text("a part a cut download left")
    assert asyncio.run(tree.put(sftp, tmp_path, "/C:/to", replace.Mover("pc-1", sftp).put)) == ["1 bytes"] * 2
    assert sftp.folders == {"/C:", "/C:/to", "/C:/to/a", "/C:/to/a/b", "/C:/to/empty"}
    assert sftp.files == {"/C:/to/one.txt": b"1", "/C:/to/a/b/two.txt": b"2"}


def test_put_into_a_folder_that_has_them_already(tmp_path):
    (tmp_path / "a").mkdir()
    sftp = FakeSFTP(folders={"/C:", "/C:/to", "/C:/to/a"})
    assert asyncio.run(tree.put(sftp, tmp_path, "/C:/to", replace.Mover("pc-1", sftp).put)) == []


def test_get_copies_the_whole_tree(tmp_path):
    sftp = FakeSFTP(folders={"/C:/r", "/C:/r/a", "/C:/r/a/b", "/C:/r/empty"},
                    files={"/C:/r/one.txt": b"1", "/C:/r/a/b/two.txt": b"2", "/C:/r/x.meshless-part": b"x"})
    assert asyncio.run(tree.get(sftp, "/C:/r", tmp_path / "out", replace.Mover("pc-1", sftp).get)) == ["1 bytes"] * 2
    assert (tmp_path / "out" / "one.txt").read_bytes() == b"1"
    assert (tmp_path / "out" / "a" / "b" / "two.txt").read_bytes() == b"2"
    assert (tmp_path / "out" / "empty").is_dir()


@pytest.mark.parametrize("name", ["..\\up.txt", "C:evil", "a\\b"])
def test_get_refuses_a_name_that_leaves_its_folder(tmp_path, name):
    sftp = FakeSFTP(folders={"/C:/r"}, files={f"/C:/r/{name}": b"x"})
    with pytest.raises(asyncssh.SFTPBadMessage):
        asyncio.run(tree.get(sftp, "/C:/r", tmp_path / "out", replace.Mover("pc-1", sftp).get))


def test_all_keeps_order_and_at_most_in_flight_at_once():
    running, most = 0, 0

    async def job(i):
        nonlocal running, most
        running += 1
        most = max(most, running)
        await asyncio.sleep(0.001 * (i % 3))
        running -= 1
        return i

    count = tree.IN_FLIGHT * 3
    assert asyncio.run(tree._all(lambda i=i: job(i) for i in range(count))) == list(range(count))
    assert most == tree.IN_FLIGHT


def test_all_raises_the_first_failure_itself():
    async def fail():
        raise asyncssh.SFTPNoSuchFile("gone")

    with pytest.raises(asyncssh.SFTPNoSuchFile):
        asyncio.run(tree._all([fail]))
