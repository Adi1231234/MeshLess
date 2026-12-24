"""Which computer a PC is, for the line it is held in (meshless_mcp/pcs.py), also where no key of this
computer is let in yet: Windows' id of the installation, read in its terminal."""

import re
from collections.abc import Sequence

from pc_lock import Target, remember
from terminal import typed

from meshless_mcp.pcs import MACHINE, SYSTEM, targets_of

GUID = re.compile(rb"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", re.IGNORECASE)


async def targets(devices: list[str]) -> Sequence[Target]:
    try:
        return await targets_of(devices)
    except ConnectionError:
        for device in devices:
            if not (found := GUID.search(await typed(device, MACHINE))):
                raise
            await remember(SYSTEM, device, found[0].decode("ascii"), device)
    return await targets_of(devices)
