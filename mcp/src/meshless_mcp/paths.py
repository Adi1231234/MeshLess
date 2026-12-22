"""Paths on a PC as the tools take them (C:\\a\\b), as SFTP writes them (/C:/a/b), and where a
transfer lands."""

import ntpath
import re
from pathlib import Path

from .shared.port import port

# A drive and a folder from its root: C:\a, C:/a, or /C:/a as SFTP writes it.
_ABSOLUTE = re.compile(r"/?[A-Za-z]:/")


def absolute(path: str) -> str:
    """`path`, which must be absolute on the PC. pkg/sftp inside MeshLess-pipe resolves any other
    path from the root of the drive its service runs on: relative\\f.txt became C:\\relative\\f.txt
    (measured)."""
    if not _ABSOLUTE.match(path.replace("\\", "/")):
        raise ValueError(f"{path!r} is not an absolute path on the PC: give its drive and every "
                         r"folder from there, such as C:\folder\file.txt")
    return path


def absolute_here(path: str) -> str:
    """`path` on this machine, which must be absolute when the server is shared: it runs in a folder
    of its own, not in the client's."""
    if port() is not None and not Path(path).is_absolute():
        raise ValueError(f"{path!r} is not an absolute path on this machine. This server is shared, so it "
                         "does not know your current folder: give the full path")
    return path


def sftp(path: str) -> str:
    """A Windows path as SFTP paths are written: C:\\a\\b becomes /C:/a/b. The slashes are what
    asyncssh and tree.py split on; pkg/sftp inside MeshLess-pipe maps /C:/a back to C:\\a, where
    a bare C: would mean the current folder on that drive (measured)."""
    path = path.replace("\\", "/")
    return path if path.startswith("/") else "/" + path


def windows(path: str) -> str:
    """An SFTP path as Windows writes it: /C:/a/b becomes C:\\a\\b."""
    return path.removeprefix("/").replace("/", "\\")


def parent(path: str) -> str:
    return sftp(ntpath.dirname(path.replace("/", "\\")))


def landing(local: str, remote: str) -> Path:
    """Where a download lands: `local`, or inside it when it is a folder already, as asyncssh does."""
    target = Path(local)
    if not target.is_dir():
        return target
    return target / ntpath.basename(remote.replace("/", "\\").rstrip("\\"))
