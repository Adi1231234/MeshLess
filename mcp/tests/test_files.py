import asyncio

import pytest
from mcp.client.client import Client

from meshless_mcp import tools  # noqa: F401  importing registers the tools
from meshless_mcp.app import mcp
from meshless_mcp.paths import absolute, landing, parent, sftp, windows


def test_sftp_path_from_windows_path():
    assert sftp(r"C:\a\b.txt") == "/C:/a/b.txt"
    assert sftp("C:/a") == "/C:/a"
    assert sftp("/C:/a") == "/C:/a"
    assert windows("/C:/a/b.txt") == r"C:\a\b.txt"


def test_parent_of_either_slash():
    assert parent(r"C:\a\b\c.txt") == "/C:/a/b"
    assert parent("C:/a/c.txt") == "/C:/a"


def test_download_lands_at_path_or_inside_an_existing_folder(tmp_path):
    assert landing(str(tmp_path / "new.txt"), r"C:\x\f.txt") == tmp_path / "new.txt"
    assert landing(str(tmp_path), r"C:\x\f.txt") == tmp_path / "f.txt"
    assert landing(str(tmp_path), "C:/x/folder/") == tmp_path / "folder"


@pytest.mark.parametrize("path", [r"C:\a\f.txt", "C:/a", "/C:/a", "d:\\"])
def test_an_absolute_path_on_the_pc_is_taken(path):
    assert absolute(path) == path


@pytest.mark.parametrize("path", [r"relative\s.txt", "s.txt", r"\a\f.txt", "C:", "C:a.txt", ""])
def test_a_path_that_is_not_absolute_is_refused(path):
    with pytest.raises(ValueError, match="not an absolute path on the PC"):
        absolute(path)


@pytest.mark.parametrize(("tool", "arguments"), [
    ("upload_file", {"local_path": __file__, "remote_path": r"relative\s.txt"}),
    ("download_file", {"remote_path": r"relative\s.txt", "local_path": __file__})])
def test_the_transfer_tools_refuse_a_relative_path_on_the_pc_before_reaching_it(tool, arguments):
    async def call():
        async with Client(mcp) as client:
            return await client.call_tool(tool, {"device": "pc-1", "lock": "shared", **arguments})
    result = asyncio.run(call())
    assert result.is_error
    assert "not an absolute path on the PC" in result.content[0].text
