"""Files and folders to and from a PC, when it is this call's turn there (pc_lock): what the tools
and the scripts use."""

from collections.abc import Awaitable, Callable
from pathlib import Path

from pc_lock import Caller, Turn

from ..turns import each
from . import moving
from .moving import Moved


async def upload(device: str, local: str, remote: str, *, lock: str, caller: Caller | None = None) -> Moved:
    """`moving.upload`."""
    if not Path(local).exists():
        raise FileNotFoundError(f"{local} does not exist on this machine")
    return await _in_turn(device, lock, "upload_file", lambda: moving.upload(device, local, remote), caller)


async def download(device: str, remote: str, local: str, *, lock: str, caller: Caller | None = None) -> Moved:
    """`moving.download`."""
    return await _in_turn(device, lock, "download_file", lambda: moving.download(device, remote, local), caller)


async def _in_turn(
    device: str, lock: str, why: str, move: Callable[[], Awaitable[Moved]], caller: Caller | None
) -> Moved:
    async def one(_device: str, _turn: Turn) -> Moved:
        return await move()

    ended = (await each([device], lock, why, one, caller=caller))[device]
    if isinstance(ended, Exception):
        raise ended
    moved, note = ended
    return moved._replace(beside=tuple(note["beside"]))
