"""gzip on this machine: whether a file is worth packing, packing it for an upload, unpacking what
a download brought packed. The PC packs and unpacks with .NET's GZipStream (pc/), the same format.

Whether to pack is told by a few samples, as the old mesh-mcp did: an exe or a log shrinks to
a half or less, a zip, a video or an installer hardly at all, and packing those costs time only.
"""

import contextlib
import gzip
import os
import shutil
import tempfile
import zlib
from collections.abc import Iterator
from pathlib import Path

SAMPLE = 256 << 10  # bytes read at the start, the middle and the end
LEAST = 1 << 20  # the least saving worth packing and unpacking for
SHARE = 0.2  # and the least share of the file it must save
LEVEL = 6  # zlib's default, as GZipStream's Optimal
RULE = {"sample": SAMPLE, "least": LEAST, "share": SHARE}  # the same rule on the PC: pc/pack.ps1


def worth(path: Path) -> bool:
    """Whether packing `path` saves at least LEAST bytes and SHARE of it, by its samples."""
    size = path.stat().st_size
    with path.open("rb") as file:
        samples = []
        for at in (0, (size - SAMPLE) // 2, size - SAMPLE):
            file.seek(max(0, at))
            samples.append(file.read(SAMPLE))
    taken = sum(map(len, samples))
    packed = sum(len(zlib.compress(sample, LEVEL)) for sample in samples)
    saving = size - size * packed / max(taken, 1)
    return saving >= max(LEAST, size * SHARE)


@contextlib.contextmanager
def packed(path: Path) -> Iterator[Path]:
    """`path` gzip-packed into a temporary file, deleted afterwards. The same file always packs to
    the same bytes (no name, no time in the header), so a cut upload of it can go on."""
    handle, name = tempfile.mkstemp(suffix=".gz", prefix="meshless-")
    try:
        with os.fdopen(handle, "wb") as out, path.open("rb") as source, \
                gzip.GzipFile(filename="", mode="wb", compresslevel=LEVEL, fileobj=out, mtime=0) as zipped:
            shutil.copyfileobj(source, zipped, 1 << 20)
        yield Path(name)
    finally:
        Path(name).unlink(missing_ok=True)


def unpack(packed: Path, raw: Path, size: int) -> None:
    """The gzip file `packed` unpacked into `raw`, which must come out `size` bytes long. gzip
    checks the CRC-32 and length its end holds, and raises BadGzipFile or EOFError."""
    with gzip.open(packed, "rb") as source, raw.open("wb") as out:
        shutil.copyfileobj(source, out, 1 << 20)
    if raw.stat().st_size != size:
        raise gzip.BadGzipFile(f"{packed} unpacked to {raw.stat().st_size:,} bytes, not {size:,}")
