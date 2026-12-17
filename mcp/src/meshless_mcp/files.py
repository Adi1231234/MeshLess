"""Moving files and folders to and from a PC over SFTP."""

import ntpath
from pathlib import Path

import asyncssh

from . import tree
from .link import channel


def _sftp(path: str) -> str:
    """A Windows path as SFTP paths are written: C:\\a\\b becomes /C:/a/b. The slashes are what
    asyncssh and tree.py split on; pkg/sftp inside MeshLess-pipe maps /C:/a back to C:\\a, where
    a bare C: would mean the current folder on that drive (measured)."""
    path = path.replace("\\", "/")
    return path if path.startswith("/") else "/" + path


def _parent(path: str) -> str:
    return _sftp(ntpath.dirname(path.replace("/", "\\")))


def _landing(local: str, remote: str) -> Path:
    """Where a download lands: `local`, or inside it when it is a folder already, as asyncssh does."""
    target = Path(local)
    if not target.is_dir():
        return target
    return target / ntpath.basename(remote.replace("/", "\\").rstrip("\\"))


async def _folder(sftp: asyncssh.SFTPClient, path: str) -> None:
    """Makes the folder `path` if missing. makedirs alone tries every level from the drive down,
    two round trips each even when all exist (215 ms measured); one look usually settles it."""
    if not await sftp.isdir(path):
        await sftp.makedirs(path, exist_ok=True)


async def _session(device: str) -> asyncssh.SFTPClient:
    return await channel(device, lambda conn: conn.start_sftp_client())


async def upload(device: str, local: str, remote: str) -> str:
    """A file to `remote`, or a folder's contents into the folder `remote`, folders made as needed."""
    source = Path(local)
    if not source.exists():
        raise FileNotFoundError(f"{local} does not exist on this machine")
    async with await _session(device) as sftp:
        if source.is_dir():
            await _folder(sftp, _sftp(remote))
            return f"a folder, {await tree.put(sftp, source, _sftp(remote))} files"
        await _folder(sftp, _parent(remote))
        await sftp.put(str(source), _sftp(remote))
        return f"{source.stat().st_size:,} bytes"


async def download(device: str, remote: str, local: str) -> str:
    """A file, or a folder with everything in it, to `local`, folders made as needed."""
    Path(local).absolute().parent.mkdir(parents=True, exist_ok=True)
    target = _landing(local, remote)
    async with await _session(device) as sftp:
        if await sftp.isdir(_sftp(remote)):
            return f"a folder, {await tree.get(sftp, _sftp(remote), target)} files"
        await sftp.get(_sftp(remote), str(target))
    return f"{target.stat().st_size:,} bytes"
