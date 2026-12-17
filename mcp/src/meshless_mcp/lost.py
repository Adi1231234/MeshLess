"""A connection to a PC lost before a call ended (its service restarted, the path died), told the
same way by every tool, with what that left behind."""

import contextlib
from collections.abc import Iterator

import asyncssh


def told(device: str, work: str) -> str:
    return f"The connection to {device} was lost before {work} ended"


@contextlib.contextmanager
def telling(conn: asyncssh.SSHClientConnection, device: str, work: str, where: str) -> Iterator[None]:
    """Turns a failure that came because `conn` closed into a ConnectionError that says so, and
    that no file `where` is half-written (transfer/__init__.py). The error itself is only how the cut
    reached this call ([WinError 64], a lost SFTP session); a failure while `conn` is still open
    (a full local disk, a refused path) passes on as it is."""
    try:
        yield
    except (OSError, asyncssh.Error) as error:
        if not conn.is_closed():
            raise
        raise ConnectionError(f"{told(device, work)}. No file {where} was left half-written: each is "
                              "replaced only once all of it arrived, so one cut midway is as it was "
                              "before. What arrived of a file of 1 MiB or more is kept, and the next "
                              "try goes on from there.") from error
