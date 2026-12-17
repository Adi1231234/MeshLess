"""A file replaced only once all of it arrived, on the PC and on this machine.

Each file is written beside its target as its part (`part_name`), then renamed over the target,
so a transfer cut midway leaves the old file whole. On the PC the rename is
posix-rename@openssh.com: pkg/sftp inside MeshLess-pipe offers it and serves it with Go's
os.Rename, which on Windows is MoveFileEx with MOVEFILE_REPLACE_EXISTING. Plain SFTP rename
refuses a target that exists. Here it is os.replace, the same call.
"""

import asyncio
import contextlib
from pathlib import Path

import asyncssh

from . import SMART_BYTES, down, part_name, up

BIG_IN_FLIGHT = 4  # files of SMART_BYTES or more at once: each also runs its own work on the PC


class Mover:
    """Files moved to and from `device` over one SFTP session. A file under SMART_BYTES is simply
    copied, and `left` holds the parts of those not yet renamed over their targets: what a cut
    upload leaves behind. A bigger one's part stays for the next try to go on from (up.py)."""

    def __init__(self, device: str, sftp: asyncssh.SFTPClient):
        self.device, self.sftp = device, sftp
        self.left: set[str] = set()
        self._big = asyncio.Semaphore(BIG_IN_FLIGHT)

    async def put(self, local: Path, remote: str) -> str:
        """`local` as the PC's file `remote`; returns how it went there, for the reply."""
        size = local.stat().st_size
        if size >= SMART_BYTES:
            async with self._big:
                return await up.put(self.device, self.sftp, local, remote)
        part = part_name(remote)
        self.left.add(part)
        await self.sftp.put(str(local), part)
        await self.sftp.posix_rename(part, remote)
        self.left.discard(part)
        return f"{size:,} bytes"

    async def get(self, remote: str, local: Path, size: int) -> str:
        """The PC's file `remote`, `size` bytes, as the local file `local`; returns how it came."""
        if size >= SMART_BYTES:
            async with self._big:
                return await down.get(self.device, self.sftp, remote, local, size)
        part = Path(part_name(str(local)))
        try:
            await self.sftp.get(remote, str(part))
            part.replace(local)
        except BaseException:
            with contextlib.suppress(OSError):
                part.unlink(missing_ok=True)
            raise
        return f"{local.stat().st_size:,} bytes"
