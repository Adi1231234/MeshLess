"""Moving files and folders to and from a PC over SFTP (files.py).

Every file is written beside its target as a part, `<target>.meshless-part`, and replaces the
target only once all of it arrived (replace.py). A file of SMART_BYTES or more also:
- is not moved when the target already holds it: same size, and the same SHA-256, computed on
  the PC (pc/) and here, so the file itself never crosses;
- crosses gzip-packed when sampling says that saves much (gz.py): packed here for an upload
  (`<target>.gz.meshless-part` on the PC, unpacked there), on the PC for a download;
- keeps its part when cut, and the next try goes on from where it stopped once the part's first
  bytes hash the same on both sides (pump.py).
up.py and down.py do that for one file each way.
"""

SUFFIX = ".meshless-part"
SMART_BYTES = 1 << 20  # below it a file is simply sent: checking costs about what sending does


def part_name(path: str) -> str:
    """The name beside `path` of the copy on its way there: always the same, so a cut transfer
    finds it again."""
    return f"{path}{SUFFIX}"


def packed_part_name(path: str) -> str:
    """The name beside `path` of its gzip copy on its way there."""
    return f"{path}.gz{SUFFIX}"
