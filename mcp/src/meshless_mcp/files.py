"""Moving files and folders to and from a PC over SFTP."""

import asyncio
import contextlib
import posixpath
from pathlib import Path
from typing import NamedTuple

import asyncssh

from . import cancel, lost, paths, replace, tree
from .link import channel

CLEANUP_SECONDS = 20  # to remove what a cut upload left: a PC out of reach does not hold the call


class Moved(NamedTuple):
    """Where a transfer put what it moved (on the PC as Windows writes it), and how much that was."""

    path: str
    how: str


async def _folder(sftp: asyncssh.SFTPClient, path: str) -> None:
    """Makes the folder `path` if missing. makedirs alone tries every level from the drive down,
    two round trips each even when all exist (215 ms measured); one look usually settles it."""
    if not await sftp.isdir(path):
        await sftp.makedirs(path, exist_ok=True)


async def _target(sftp: asyncssh.SFTPClient, source: Path, remote: str) -> str:
    """Where the file `source` goes: `remote`, or inside it when it is a folder already, as a
    download lands (`paths.landing`). Both looks cost one round trip; a missing folder is made."""
    path, parent = paths.sftp(remote), paths.parent(remote)
    is_folder, has_parent = await asyncio.gather(sftp.isdir(path), sftp.isdir(parent))
    if is_folder:
        return posixpath.join(path, source.name)
    if not has_parent:
        await sftp.makedirs(parent, exist_ok=True)
    return path


async def _session(device: str) -> tuple[asyncssh.SSHClientConnection, asyncssh.SFTPClient]:
    """An SFTP session on `device`, and the connection it runs on."""
    async def start(conn: asyncssh.SSHClientConnection):
        return conn, await conn.start_sftp_client()
    return await channel(device, start)


async def upload(device: str, local: str, remote: str) -> Moved:
    """A file to `remote`, or a folder's contents into the folder `remote`, folders made as needed.
    Each file replaces its target only once all of it arrived (replace.py)."""
    source = Path(local)
    if not source.exists():
        raise FileNotFoundError(f"{local} does not exist on this machine")
    return await cancel.once(_upload(device, source, remote))


async def _upload(device: str, source: Path, remote: str) -> Moved:
    conn, sftp = await _session(device)
    sent = replace.Uploads(sftp)
    try:
        with lost.telling(conn, device, "the upload", "on it"):
            async with sftp:
                if source.is_dir():
                    await _folder(sftp, paths.sftp(remote))
                    count = await tree.put(sftp, source, paths.sftp(remote), sent.put)
                    return Moved(paths.windows(paths.sftp(remote)), f"a folder, {count} files")
                target = await _target(sftp, source, remote)
                await sent.put(source, target)
                return Moved(paths.windows(target), f"{source.stat().st_size:,} bytes")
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
        async with asyncio.timeout(CLEANUP_SECONDS):
            _, sftp = await _session(device)
            async with sftp:
                # One already renamed over its target is gone, and its removal fails: that is fine.
                await asyncio.gather(*(sftp.remove(part) for part in parts), return_exceptions=True)


async def download(device: str, remote: str, local: str) -> Moved:
    """A file, or a folder with everything in it, to `local`, folders made as needed. Each file
    replaces one already here only once all of it arrived (replace.py)."""
    return await cancel.once(_download(device, remote, local))


async def _download(device: str, remote: str, local: str) -> Moved:
    Path(local).absolute().parent.mkdir(parents=True, exist_ok=True)
    target = paths.landing(local, remote)
    conn, sftp = await _session(device)
    with lost.telling(conn, device, "the download", "here"):
        async with sftp:
            if await sftp.isdir(paths.sftp(remote)):
                count = await tree.get(sftp, paths.sftp(remote), target)
                return Moved(str(target), f"a folder, {count} files")
            await replace.get(sftp, paths.sftp(remote), target)
    return Moved(str(target), f"{target.stat().st_size:,} bytes")
