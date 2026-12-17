"""Moving files to and from PCs."""

from .. import files
from ..app import tool


@tool
async def upload_file(device: str, local_path: str, remote_path: str) -> str:
    """Upload a local file, or a whole folder, to a PC.

    Give absolute paths. A file goes to remote_path, or into it when that is a folder
    already; a folder's contents go into the folder remote_path, keeping their layout.
    Missing folders are made. An existing file at the target is replaced without warning
    (check first with run_command Test-Path when unsure), but only once the whole new file
    arrived: a cut upload leaves it as it was.
    """
    how = await files.upload(device, local_path, remote_path)
    return f"Uploaded {local_path} -> {device}:{remote_path} ({how})"


@tool
async def download_file(device: str, remote_path: str, local_path: str) -> str:
    """Download a file, or a whole folder, from a PC to this machine.

    Give absolute paths. Missing local folders are made. An existing file is replaced, but
    only once the whole new file arrived: a cut download leaves it as it was.
    """
    how = await files.download(device, remote_path, local_path)
    return f"Downloaded {device}:{remote_path} -> {local_path} ({how})"
