"""A file's bytes moved from an offset on, a chunk at a time, so a cut transfer goes on where it
stopped instead of from the start.

asyncssh's own put and get always start at byte 0. Here each chunk is one asyncssh read or write
at its offset, which asyncssh splits into 16 KiB requests, up to 128 in flight (pkg/sftp inside
MeshLess-pipe offers no limits@openssh.com to raise either). A chunk starts only once the one
before it fully arrived, so after a cut every byte before the last chunk reached is in place.
"""

import hashlib
from pathlib import Path

import asyncssh

CHUNK = 4 << 20  # the most a cut costs again; one round trip of pause per chunk


def start(part_size: int) -> int:
    """Where a transfer whose part holds `part_size` bytes may go on: the start of the last chunk
    it reached. Inside that chunk the PC may have written later blocks before earlier ones."""
    return max(0, (part_size - 1) // CHUNK * CHUNK)


def sha(path: Path, count: int | None = None) -> str:
    """The SHA-256 of `path`'s first `count` bytes, or of all of it, as pc/sha.ps1 has it."""
    left = path.stat().st_size if count is None else count
    digest = hashlib.sha256()
    with path.open("rb") as file:
        while left > 0 and (block := file.read(min(CHUNK, left))):
            digest.update(block)
            left -= len(block)
    return digest.hexdigest()


async def send(sftp: asyncssh.SFTPClient, local: Path, remote: str, at: int) -> None:
    """The local file `local` into the PC's file `remote` from byte `at` on, then cut to its size."""
    size = local.stat().st_size
    async with sftp.open(remote, asyncssh.FXF_WRITE | asyncssh.FXF_CREAT, encoding=None) as out:
        with local.open("rb") as source:
            source.seek(at)
            while block := source.read(CHUNK):
                await out.write(block, at)
                at += len(block)
        await out.truncate(size)


async def fetch(sftp: asyncssh.SFTPClient, remote: str, local: Path, at: int, size: int) -> None:
    """The first `size` bytes of the PC's file `remote` into the local file `local` from byte `at` on."""
    async with sftp.open(remote, asyncssh.FXF_READ, encoding=None) as source:
        with local.open("r+b" if local.exists() else "wb") as out:
            out.seek(at)
            while at < size:
                block = await source.read(min(CHUNK, size - at), at)
                if not block:
                    raise EOFError(f"{remote} ended at byte {at:,} of {size:,}")
                out.write(block)
                at += len(block)
            out.truncate(size)
