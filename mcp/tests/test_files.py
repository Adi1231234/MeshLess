from meshless_mcp.files import _landing, _parent, _sftp


def test_sftp_path_from_windows_path():
    assert _sftp(r"C:\a\b.txt") == "/C:/a/b.txt"
    assert _sftp("C:/a") == "/C:/a"
    assert _sftp("/C:/a") == "/C:/a"


def test_parent_of_either_slash():
    assert _parent(r"C:\a\b\c.txt") == "/C:/a/b"
    assert _parent("C:/a/c.txt") == "/C:/a"


def test_download_lands_at_path_or_inside_an_existing_folder(tmp_path):
    assert _landing(str(tmp_path / "new.txt"), r"C:\x\f.txt") == tmp_path / "new.txt"
    assert _landing(str(tmp_path), r"C:\x\f.txt") == tmp_path / "f.txt"
    assert _landing(str(tmp_path), "C:/x/folder/") == tmp_path / "folder"
