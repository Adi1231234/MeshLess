"""Which computer a device is, for the line that all servers of this computer share (pc_lock): each
server knows a PC by an id of its own, so its key there is Windows' own id of the installation."""

import asyncio
from collections.abc import Iterable

from pc_lock import Target, pc_key, remember

from . import hub
from .command import ask
from .link import connected
from .outcome import succeeded

SYSTEM = "meshless"
MACHINE = r"(Get-ItemProperty HKLM:\SOFTWARE\Microsoft\Cryptography).MachineGuid"

_known: dict[str, Target] = {}


async def _target(device: str) -> Target:
    if device not in _known:
        pc = await pc_key(SYSTEM, device)
        if pc is None:
            reply = await ask(device, MACHINE)
            if not succeeded(reply):
                raise ConnectionError(reply["result"].strip())
            pc = reply["result"].strip()
            await remember(SYSTEM, device, pc, device)
        _known[device] = Target(pc, device)
    return _known[device]


async def targets_of(devices: Iterable[str]) -> list[Target]:
    """For a hold: also of a PC that is offline now, if it was seen before."""
    return await asyncio.gather(*(_target(device) for device in dict.fromkeys(devices)))


async def reachable(devices: Iterable[str]) -> dict[str, Target | OSError]:
    """For a call: a PC that is offline fails at once, rather than after the wait for its turn."""
    devices = list(dict.fromkeys(devices))
    online = {}
    if not all(connected(device) for device in devices):
        online = {each["id"]: each["online"] for each in await hub.devices()}

    async def one(device: str) -> Target | OSError:
        if not connected(device) and not online.get(device):
            why = "it is offline" if device in online else "the hub does not know it"
            return ConnectionError(f"could not reach {device}: {why}")
        try:
            return await _target(device)
        except OSError as error:
            return error

    return dict(zip(devices, await asyncio.gather(*map(one, devices)), strict=True))
