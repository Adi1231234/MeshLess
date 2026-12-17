"""An in-memory SFTP client, as far as transfer/ uses asyncssh's."""

import asyncio
from pathlib import Path
from types import SimpleNamespace

import asyncssh
from fake_file import FakeFile

DIR, FILE = asyncssh.FILEXFER_TYPE_DIRECTORY, asyncssh.FILEXFER_TYPE_REGULAR


class FakeSFTP:
    """Remote folders and files, keyed by SFTP path; records every call. With `cut_after` set,
    an upload writes that many bytes and then waits until it is cancelled. With `lose_at` set, a
    file opened (pump.py) loses the connection at a read or write from that byte on. A file of at
    most `limits.max_write_len` bytes is uploaded with open, write and close, a longer one with
    put."""

    limits = SimpleNamespace(max_write_len=8)

    def __init__(self, folders=(), files=None, cut_after=None, lose_at=None):
        self.folders, self.files, self.calls = set(folders), dict(files or {}), []
        self.cut_after, self.lose_at = cut_after, lose_at
        self.failing = ""  # a request of FakeFile's that answers with an error
        self.writing = asyncio.Event()
        self.moved = 0  # bytes read or written through open files

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        await asyncio.sleep(0)  # asyncssh waits here for the PC to end the session
        return False

    async def mkdir(self, path):
        self.calls.append(("mkdir", path))
        parent = path.rsplit("/", 1)[0]
        if path in self.folders or parent not in self.folders:
            raise asyncssh.SFTPFailure(path)
        self.folders.add(path)

    async def makedirs(self, path, exist_ok=False):  # noqa: ARG002 (asyncssh's signature)
        self.folders.add(path)

    async def isdir(self, path):
        return path in self.folders

    async def put(self, local, remote):
        data = Path(local).read_bytes()
        if self.cut_after is None:
            self.files[remote] = data
            return
        self.files[remote] = data[:self.cut_after]
        self.writing.set()
        await asyncio.Event().wait()

    async def posix_rename(self, old, new):
        self.calls.append(("posix_rename", old, new))
        self.files[new] = self.files.pop(old)

    async def remove(self, path):
        self.calls.append(("remove", path))
        if path not in self.files:
            raise asyncssh.SFTPNoSuchFile(path)
        del self.files[path]

    async def stat(self, path):
        if path in self.folders:
            return SimpleNamespace(type=DIR, size=0)
        if path not in self.files:
            raise asyncssh.SFTPNoSuchFile(path)
        return SimpleNamespace(type=FILE, size=len(self.files[path]))

    def open(self, path, flags, encoding="utf-8", block_size=-1):  # noqa: ARG002 (asyncssh's signature)
        self.calls.append(("open", path))
        if not flags & asyncssh.FXF_CREAT and path not in self.files:
            raise asyncssh.SFTPNoSuchFile(path)
        self.files.setdefault(path, b"")
        return FakeFile(self, path)

    async def readdir(self, path):
        def entry(name, kind, size=0):
            return SimpleNamespace(filename=name, attrs=SimpleNamespace(type=kind, size=size))
        prefix = path + "/"
        names = [entry(".", DIR), entry("..", DIR)]
        names += [entry(f[len(prefix):], DIR) for f in self.folders if _child(prefix, f)]
        names += [entry(f[len(prefix):], FILE, len(d)) for f, d in self.files.items() if _child(prefix, f)]
        return names

    async def get(self, remote, local):
        if remote not in self.files:
            raise asyncssh.SFTPNoSuchFile(remote)
        Path(local).write_bytes(self.files[remote])


def _child(prefix: str, path: str) -> bool:
    return path.startswith(prefix) and "/" not in path[len(prefix):]


class FakeConnection:
    """The SSH connection an SFTP session runs on; `close` is the PC's service going away."""

    def __init__(self, sftp: FakeSFTP):
        self.sftp, self.closed = sftp, False

    async def start_sftp_client(self) -> FakeSFTP:
        return self.sftp

    def is_closed(self) -> bool:
        return self.closed


def reach(monkeypatch, files_module, sftp: FakeSFTP) -> FakeConnection:
    """Every SFTP session files.py opens is `sftp`, on the connection returned."""
    conn = FakeConnection(sftp)

    async def channel(_device, opening):
        return await opening(conn)
    monkeypatch.setattr(files_module, "channel", channel)
    return conn
