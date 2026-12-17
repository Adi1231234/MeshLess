"""Moving files to and from PCs."""

from typing import Annotated

from pydantic import AfterValidator

from .. import files
from ..app import tool
from ..paths import absolute

# Checked before the call reaches the PC, where a relative path would land in a drive's root.
OnThePC = Annotated[str, AfterValidator(absolute)]


@tool
async def upload_file(device: str, local_path: str, remote_path: OnThePC) -> str:
    """Upload a local file, or a whole folder, to a PC.

    Give absolute paths: a remote_path without its drive is refused. A file goes to
    remote_path, or into it when that is a folder already; a folder's contents go into the
    folder remote_path, keeping their layout. Missing folders are made. An existing file at
    the target is replaced without warning (check first with run_command Test-Path when
    unsure), but only once the whole new file arrived: a cut upload leaves it as it was.
    """
    moved = await files.upload(device, local_path, remote_path)
    return f"Uploaded {local_path} -> {device}:{moved.path} ({moved.how})"


@tool
async def download_file(device: str, remote_path: OnThePC, local_path: str) -> str:
    """Download a file, or a whole folder, from a PC to this machine.

    Give absolute paths: a remote_path without its drive is refused. A file goes to
    local_path, or into it when that is a folder already. Missing local folders are made. An
    existing file is replaced, but only once the whole new file arrived: a cut download
    leaves it as it was.
    """
    moved = await files.download(device, remote_path, local_path)
    return f"Downloaded {device}:{remote_path} -> {moved.path} ({moved.how})"
