"""A folder copied with many files in flight at once.

Each file costs a few round trips of its own (open, write or read, close). asyncssh's recursive
copy pays them one file after another, so a folder of small files moved at a few percent of the
link (measured: 50-60 ms a file at a 16 ms round trip). Every file is moved by replace.Mover,
and replaces its target only once all of it arrived. Parts a cut transfer left are skipped.
"""

import asyncio
import itertools
import os
import posixpath
from collections.abc import Awaitable, Callable
from pathlib import Path

import asyncssh

from . import SUFFIX

IN_FLIGHT = 32  # files at once: 16 left uploads 30% slower, 64 gained little (docs/findings.md)


async def put(sftp: asyncssh.SFTPClient, source: Path, remote: str,
              send: Callable[[Path, str], Awaitable[str]]) -> list[str]:
    """The contents of folder `source` into the existing folder `remote`, each file sent with
    `send` (replace.Mover.put); returns what `send` told of each."""
    folders, files = [], []
    for root, dirs, names in os.walk(source):
        rel = Path(root).relative_to(source).as_posix()
        here = remote if rel == "." else posixpath.join(remote, rel)
        folders += [posixpath.join(here, d) for d in dirs]
        files += [(Path(root, n), posixpath.join(here, n)) for n in names if not n.endswith(SUFFIX)]
    for _, level in itertools.groupby(sorted(folders, key=_depth), key=_depth):
        await _all(lambda f=f: _mkdir(sftp, f) for f in level)  # parents before their children
    return await _all(lambda s=s, d=d: send(s, d) for s, d in files)


async def get(sftp: asyncssh.SFTPClient, remote: str, target: Path,
              fetch: Callable[[str, Path, int], Awaitable[str]]) -> list[str]:
    """The folder `remote` with everything in it, as the folder `target`, each file fetched with
    `fetch` (replace.Mover.get); returns what `fetch` told of each."""
    files, level = [], [(remote, target)]
    while level:
        listings = await _all(lambda r=r: sftp.readdir(r) for r, _ in level)
        deeper = []
        for (here, there), names in zip(level, listings, strict=True):
            there.mkdir(exist_ok=True)
            for entry in names:
                name = entry.filename
                if name in (".", "..") or name.endswith(SUFFIX):
                    continue
                if not _safe(name):
                    raise asyncssh.SFTPBadMessage(f"Invalid file name {name!r}")
                if entry.attrs.type == asyncssh.FILEXFER_TYPE_DIRECTORY:
                    deeper.append((posixpath.join(here, name), there / name))
                else:
                    files.append((posixpath.join(here, name), there / name, entry.attrs.size or 0))
        level = deeper
    return await _all(lambda s=s, d=d, n=n: fetch(s, d, n) for s, d, n in files)


async def _all(jobs) -> list:
    """Runs every job, IN_FLIGHT at a time, and returns their results in order.

    The first failure stops the rest and is raised.
    """
    jobs = list(jobs)
    results: list = [None] * len(jobs)
    queue = iter(enumerate(jobs))

    async def worker() -> None:
        for i, job in queue:  # shared: each worker takes the next job
            results[i] = await job()

    try:
        async with asyncio.TaskGroup() as group:
            for _ in range(IN_FLIGHT):
                group.create_task(worker())
    except ExceptionGroup as failed:
        raise failed.exceptions[0] from None
    return results


async def _mkdir(sftp: asyncssh.SFTPClient, folder: str) -> None:
    try:
        await sftp.mkdir(folder)
    except asyncssh.SFTPError:
        if not await sftp.isdir(folder):
            raise


def _depth(path: str) -> int:
    return path.count("/")


def _safe(name: str) -> bool:
    """A name from the PC that stays inside its folder here."""
    return not any(c in name for c in '/\\:') and name not in ("", ".", "..")
