"""Moving files and folders to and from a PC over SFTP."""

import ntpath
import os
from pathlib import Path

from .link import connect


def _sftp(path: str) -> str:
    """A Windows path as Windows' SFTP server takes it: C:\\a\\b becomes /C:/a/b."""
    path = path.replace("\\", "/")
    return path if path.startswith("/") else "/" + path


def _parent(path: str) -> str:
    return _sftp(ntpath.dirname(path.replace("/", "\\")))


async def upload(device: str, local: str, remote: str) -> str:
    """A file to `remote`, or a folder's contents into the folder `remote`, folders made as needed."""
    source = Path(local)
    async with (await connect(device)).start_sftp_client() as sftp:
        if source.is_dir():
            await sftp.makedirs(_sftp(remote), exist_ok=True)
            entries = [str(p) for p in source.iterdir()]
            if entries:
                await sftp.put(entries, _sftp(remote), recurse=True)
            return f"{len(entries)} entries"
        await sftp.makedirs(_parent(remote), exist_ok=True)
        await sftp.put(str(source), _sftp(remote))
        return f"{source.stat().st_size:,} bytes"


async def download(device: str, remote: str, local: str) -> str:
    """A file, or a folder with everything in it, to `local`, folders made as needed."""
    os.makedirs(os.path.dirname(os.path.abspath(local)), exist_ok=True)
    async with (await connect(device)).start_sftp_client() as sftp:
        await sftp.get(_sftp(remote), local, recurse=True)
    target = Path(local)
    return "a folder" if target.is_dir() else f"{target.stat().st_size:,} bytes"
