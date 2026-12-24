"""Moving files to and from PCs."""

from typing import Annotated

from mcp.server.mcpserver import Context
from pc_lock.tools import caller_of
from pydantic import AfterValidator

from ..app import tool
from ..paths import absolute, absolute_here
from ..transfer import files
from ..transfer.moving import Moved
from .arguments import Lock

# Checked before the call reaches the PC, where a relative path would land in a drive's root.
OnThePC = Annotated[str, AfterValidator(absolute)]
Here = Annotated[str, AfterValidator(absolute_here)]


@tool
async def upload_file(device: str, local_path: Here, remote_path: OnThePC, ctx: Context, lock: Lock = "") -> str:
    """Upload a local file, or a whole folder, to a PC.

    Give absolute paths: a remote_path without its drive is refused. A file goes to
    remote_path, or into it when that is a folder already; a folder's contents go into the
    folder remote_path, keeping their layout; a remote_path ending in a backslash is a folder.
    Missing folders are made. An existing file at the target is replaced without warning (check
    first with run_command Test-Path when unsure), but only once the whole new file arrived: a
    cut upload leaves it as it was. Files of 1 MiB or more are skipped when the PC already holds
    them unchanged, packed on the wire when that helps, and a cut one goes on where it stopped
    when uploaded again.
    """
    moved = await files.upload(device, local_path, remote_path, lock=lock, caller=caller_of(ctx))
    return f"Uploaded {local_path} -> {device}:{moved.path} ({moved.how}){_beside(moved)}"


@tool
async def download_file(device: str, remote_path: OnThePC, local_path: Here, ctx: Context, lock: Lock = "") -> str:
    """Download a file, or a whole folder, from a PC to this machine.

    Give absolute paths: a remote_path without its drive is refused. A file goes to
    local_path, or into it when that is a folder already. Missing local folders are made. An
    existing file is replaced, but only once the whole new file arrived: a cut download
    leaves it as it was. Files of 1 MiB or more are skipped when this machine already holds them
    unchanged, packed on the wire when that helps, and a cut one goes on where it stopped when
    downloaded again.
    """
    moved = await files.download(device, remote_path, local_path, lock=lock, caller=caller_of(ctx))
    return f"Downloaded {device}:{remote_path} -> {moved.path} ({moved.how}){_beside(moved)}"


def _beside(moved: Moved) -> str:
    return f"; meanwhile on the PC: {'; '.join(moved.beside)}" if moved.beside else ""
