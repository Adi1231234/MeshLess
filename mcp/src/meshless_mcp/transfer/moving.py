"""Moving files and folders to and from a PC over SFTP, whoever's turn it is there (files.py asks that)."""

import asyncio
import contextlib
import posixpath
from pathlib import Path
from typing import NamedTuple

import asyncssh
from pc_lock import once

from .. import lost, paths
from ..link import channel
from . import how, replace, tree

CLEANUP_SECONDS = 20  # to remove what a cut upload left: a PC out of reach does not hold the call


class Moved(NamedTuple):
    """Where a transfer put what it moved (on the PC as Windows writes it), and how much that was."""

    path: str
    how: str
    beside: tuple[str, ...] = ()  # what others did on the PC meanwhile (files.py)


async def _folder(sftp: asyncssh.SFTPClient, path: str) -> None:
    """Makes the folder `path` if missing. makedirs alone tries every level from the drive down,
    two round trips each even when all exist (215 ms measured); one look usually settles it."""
    if not await sftp.isdir(path):
        await sftp.makedirs(path, exist_ok=True)


async def _target(sftp: asyncssh.SFTPClient, source: Path, remote: str) -> str:
    """Where the file `source` goes: `remote`, or inside it when it is a folder already or ends
    in a slash, as a download lands (`paths.landing`). Both looks cost one round trip; a missing
    folder is made."""
    if remote.endswith(("\\", "/")):
        await _folder(sftp, paths.parent(remote))
        return posixpath.join(paths.sftp(remote), source.name)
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
    Each file replaces its target only once all of it arrived (transfer/__init__.py)."""
    source = Path(local)
    if not source.exists():
        raise FileNotFoundError(f"{local} does not exist on this machine")
    return await once(_upload(device, source, remote))


async def _upload(device: str, source: Path, remote: str) -> Moved:
    conn, sftp = await _session(device)
    mover = replace.Mover(device, sftp)
    try:
        with lost.telling(conn, device, "the upload", "on it"):
            async with sftp:
                if source.is_dir():
                    folder = paths.sftp(remote)
                    await _folder(sftp, folder)
                    each = await tree.put(sftp, source, folder, mover.put)
                    return Moved(paths.windows(folder), how.folder(each))
                target = await _target(sftp, source, remote)
                return Moved(paths.windows(target), await mover.put(source, target))
    except BaseException:
        await _remove(device, mover.left)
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
    replaces one already here only once all of it arrived (transfer/__init__.py)."""
    return await once(_download(device, remote, local))


async def _download(device: str, remote: str, local: str) -> Moved:
    target = paths.landing(local, remote)
    conn, sftp = await _session(device)
    with lost.telling(conn, device, "the download", "here"):
        async with sftp:
            mover = replace.Mover(device, sftp)
            attrs = await sftp.stat(paths.sftp(remote))
            # Only now, so a PC out of reach or a missing remote path leaves no empty folders here.
            target.absolute().parent.mkdir(parents=True, exist_ok=True)
            if attrs.type == asyncssh.FILEXFER_TYPE_DIRECTORY:
                each = await tree.get(sftp, paths.sftp(remote), target, mover.get)
                return Moved(str(target), how.folder(each))
            return Moved(str(target), await mover.get(paths.sftp(remote), target, attrs.size or 0))
