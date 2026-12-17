"""One file of SMART_BYTES or more to the PC: left alone when the target already holds it, packed
when that saves much, and going on from a cut try's part (see __init__.py)."""

import asyncio
import contextlib
from pathlib import Path

import asyncssh

from .. import paths
from . import gz, how, packed_part_name, part_name, pc, pump


async def _size(sftp: asyncssh.SFTPClient, path: str) -> int:
    """The size of the PC's file `path`, or -1 when there is none."""
    try:
        return (await sftp.stat(path)).size or 0
    except asyncssh.SFTPNoSuchFile:
        return -1


async def _remove(sftp: asyncssh.SFTPClient, *names: str) -> None:
    for name in names:
        with contextlib.suppress(asyncssh.SFTPNoSuchFile):
            await sftp.remove(name)


async def put(device: str, sftp: asyncssh.SFTPClient, local: Path, remote: str) -> str:
    """`local` as the PC's file `remote`; returns how it went there, for the reply."""
    size = local.stat().st_size
    raw, packed = part_name(remote), packed_part_name(remote)
    target_size, raw_size, packed_size = await asyncio.gather(*(_size(sftp, p) for p in (remote, raw, packed)))
    pack = await asyncio.to_thread(gz.worth, local)
    part, part_size, other, other_size = (packed, packed_size, raw, raw_size) if pack else \
        (raw, raw_size, packed, packed_size)
    at = pump.start(part_size)
    told = {"same": False, "prefix": None}
    if target_size == size or at:
        sha = await asyncio.to_thread(pump.sha, local) if target_size == size else None
        told = await pc.call(device, "check", {"target": paths.windows(remote), "sha": sha,
                                               "part": paths.windows(part), "count": at}, size)
    if told["same"]:
        await _remove(sftp, *(name for name, s in ((raw, raw_size), (packed, packed_size)) if s >= 0))
        return how.UNCHANGED
    if other_size >= 0:
        await _remove(sftp, other)  # a try of the file as it was, or packed otherwise
    with gz.packed(local) if pack else contextlib.nullcontext(local) as stream:
        sending = stream.stat().st_size
        if at and (at > sending or await asyncio.to_thread(pump.sha, stream, at) != told["prefix"]):
            at = 0
        await pump.send(sftp, stream, part, at)
    if pack:
        await pc.call(device, "unpack", {"packed": paths.windows(packed), "part": paths.windows(raw),
                                         "size": size}, size)
    await sftp.posix_rename(raw, remote)
    return how.told(size, sending, at, pack)

