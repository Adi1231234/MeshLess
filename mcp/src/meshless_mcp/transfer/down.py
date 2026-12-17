"""One file of SMART_BYTES or more from the PC: left alone when this machine already holds it,
packed on the PC when that saves much, and going on from a cut try's part (see __init__.py)."""

import asyncio
import contextlib
import gzip
import zlib
from pathlib import Path

import asyncssh

from .. import paths
from . import gz, how, packed_part_name, part_name, pc, pump


def _size(path: Path) -> int:
    return path.stat().st_size if path.is_file() else -1


async def get(device: str, sftp: asyncssh.SFTPClient, remote: str, local: Path, size: int) -> str:
    """The PC's file `remote`, `size` bytes, as the local file `local`; returns how it came."""
    raw, packed = Path(part_name(str(local))), Path(packed_part_name(str(local)))
    sha = await asyncio.to_thread(pump.sha, local) if _size(local) == size else None
    counts = {"raw": pump.start(_size(raw)), "packed": pump.start(_size(packed))}
    told = await pc.call(device, "pack", {"source": paths.windows(remote), "sha": sha, "counts": counts,
                                          **gz.RULE}, size)
    if told["same"]:
        raw.unlink(missing_ok=True)
        packed.unlink(missing_ok=True)
        return how.UNCHANGED
    part, other = (packed, raw) if told["packed"] else (raw, packed)
    other.unlink(missing_ok=True)  # a try of the file as it was, or packed otherwise
    at = counts["packed" if told["packed"] else "raw"]
    if at and (at > told["size"] or await asyncio.to_thread(pump.sha, part, at) != told["prefix"]):
        at = 0
    await pump.fetch(sftp, paths.sftp(told["fetch"]), part, at, told["size"])
    if told["packed"]:
        try:
            await asyncio.to_thread(gz.unpack, packed, raw, size)
        except (gzip.BadGzipFile, EOFError, zlib.error):
            packed.unlink()  # one that does not unpack is no start for another try
            raise
        packed.unlink()
        with contextlib.suppress(asyncssh.SFTPError):
            await sftp.remove(paths.sftp(told["fetch"]))
    raw.replace(local)
    return how.told(_size(local), told["size"], at, told["packed"])
