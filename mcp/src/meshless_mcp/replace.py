"""A file replaced only once all of it arrived, on the PC and on this machine.

Each file is written beside its target under a name of its own, then renamed over the target, so
a transfer cut midway leaves the old file whole. On the PC the rename is posix-rename@openssh.com:
pkg/sftp inside MeshLess-pipe offers it and serves it with Go's os.Rename, which on Windows is
MoveFileEx with MOVEFILE_REPLACE_EXISTING. Plain SFTP rename refuses a target that exists. Here it
is os.replace, the same call.
"""

import contextlib
import secrets
from pathlib import Path

import asyncssh

SUFFIX = ".meshless-part"


def part_name(path: str) -> str:
    """A fresh name beside `path` for the copy on its way there."""
    return f"{path}.{secrets.token_hex(4)}{SUFFIX}"


class Uploads:
    """Files sent to the PC over one SFTP session. `left` holds the part names not yet renamed
    over their targets: what a cut upload leaves behind."""

    def __init__(self, sftp: asyncssh.SFTPClient):
        self.sftp = sftp
        self.left: set[str] = set()

    async def put(self, local: Path, remote: str) -> None:
        part = part_name(remote)
        self.left.add(part)
        await self.sftp.put(str(local), part)
        await self.sftp.posix_rename(part, remote)
        self.left.discard(part)


async def get(sftp: asyncssh.SFTPClient, remote: str, local: Path) -> None:
    """The PC's file `remote` as the local file `local`, which only a complete copy replaces."""
    part = Path(part_name(str(local)))
    try:
        await sftp.get(remote, str(part))
        part.replace(local)
    except BaseException:
        with contextlib.suppress(OSError):
            part.unlink(missing_ok=True)
        raise
