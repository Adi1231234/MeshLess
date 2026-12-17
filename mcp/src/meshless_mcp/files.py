"""Moving files and folders to and from a PC over SFTP."""

import asyncio
import contextlib
import ntpath
import posixpath
from pathlib import Path

import asyncssh

from . import cancel, replace, tree
from .link import channel

CLEANUP_SECONDS = 20  # to remove what a cut upload left: a PC out of reach does not hold the call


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


async def _target(sftp: asyncssh.SFTPClient, source: Path, remote: str) -> str:
    """Where the file `source` goes: `remote`, or inside it when it is a folder already, as a
    download lands (`_landing`). Both looks cost one round trip; a missing folder is made."""
    path, parent = _sftp(remote), _parent(remote)
    is_folder, has_parent = await asyncio.gather(sftp.isdir(path), sftp.isdir(parent))
    if is_folder:
        return posixpath.join(path, source.name)
    if not has_parent:
        await sftp.makedirs(parent, exist_ok=True)
    return path


async def _session(device: str) -> asyncssh.SFTPClient:
    return await channel(device, lambda conn: conn.start_sftp_client())


async def upload(device: str, local: str, remote: str) -> str:
    """A file to `remote`, or a folder's contents into the folder `remote`, folders made as needed.
    Each file replaces its target only once all of it arrived (replace.py)."""
    source = Path(local)
    if not source.exists():
        raise FileNotFoundError(f"{local} does not exist on this machine")
    return await cancel.once(_upload(device, source, remote))


async def _upload(device: str, source: Path, remote: str) -> str:
    sftp = await _session(device)
    sent = replace.Uploads(sftp)
    try:
        async with sftp:
            if source.is_dir():
                await _folder(sftp, _sftp(remote))
                return f"a folder, {await tree.put(sftp, source, _sftp(remote), sent.put)} files"
            await sent.put(source, await _target(sftp, source, remote))
            return f"{source.stat().st_size:,} bytes"
    except BaseException:
        await _remove(device, sent.left)
        raise


async def _remove(device: str, parts: set[str]) -> None:
    """Deletes the parts a cut upload left, in a session of its own: the PC closes a session's
    files only as that session ends, and Windows deletes no file that is still open. Best
    effort, since the PC may be out of reach; the upload's own failure is what the call reports."""
    if not parts:
        return
    with contextlib.suppress(OSError, asyncssh.Error, TimeoutError):
        async with asyncio.timeout(CLEANUP_SECONDS), await _session(device) as sftp:
            # One already renamed over its target is gone, and its removal fails: that is fine.
            await asyncio.gather(*(sftp.remove(part) for part in parts), return_exceptions=True)


async def download(device: str, remote: str, local: str) -> str:
    """A file, or a folder with everything in it, to `local`, folders made as needed. Each file
    replaces one already here only once all of it arrived (replace.py)."""
    return await cancel.once(_download(device, remote, local))


async def _download(device: str, remote: str, local: str) -> str:
    Path(local).absolute().parent.mkdir(parents=True, exist_ok=True)
    target = _landing(local, remote)
    async with await _session(device) as sftp:
        if await sftp.isdir(_sftp(remote)):
            return f"a folder, {await tree.get(sftp, _sftp(remote), target)} files"
        await replace.get(sftp, _sftp(remote), target)
    return f"{target.stat().st_size:,} bytes"
