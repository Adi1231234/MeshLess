"""Finding PCs, checking them, and powering them off, on again or to sleep."""

import json
import re

from mcp.server.mcpserver import Context
from mcp.server.mcpserver.exceptions import ToolError
from pc_lock import check, in_use
from pc_lock.arguments import LockAlone
from pc_lock.tools import caller_of

from .. import hub
from ..app import tool
from ..command import ask, failed, on_each
from ..link import server_version
from ..outcome import succeeded, summary
from ..pcs import SYSTEM
from ..power import Action, power
from ..turns import each

_INFO = """\
$os = Get-CimInstance Win32_OperatingSystem
[ordered]@{
  computer_name = $env:COMPUTERNAME
  os = "$($os.Caption) $($os.Version)"
  user = (Get-CimInstance Win32_ComputerSystem).UserName
  up_since = $os.LastBootUpTime.ToString('s')
  addresses = @(Get-NetIPAddress |
    Where-Object { $_.PrefixOrigin -ne 'WellKnown' -and $_.AddressState -eq 'Preferred' } |
    ForEach-Object IPAddress)
} | ConvertTo-Json
"""
# The SSH server inside MeshLess-pipe names its version from 0.8.4 on: SSH-2.0-MeshLess-pipe_<version>.
_PIPE_VERSION = re.compile(r"MeshLess-pipe_(\S+)")


@tool
async def list_devices() -> list[dict]:
    """Every PC: its "id" (pass it to the other tools), its "name", whether it is "online"
    (connected to the hub right now), "connectedAt" (when it last connected, or null if never),
    "version" (the MeshLess version it said it runs then, or null), and "state": null, or
    "removing" (MeshLess is to be uninstalled from it) or "uninstalled", since "stateAt". "in_use":
    who uses it now, for what, and how many wait for it, or null."""
    used = await in_use(SYSTEM)
    return [device | {"in_use": used.get(device["id"])} for device in await hub.devices()]


@tool
async def probe_devices(devices: list[str]) -> dict[str, bool]:
    """Whether each PC really answers a command right now, checked in parallel."""
    online = {d["id"] for d in await hub.devices() if d["online"]}
    replies = await on_each([d for d in devices if d in online], lambda device: ask(device, "1"))
    return {d: bool(replies.get(d, {}).get("complete")) for d in devices}


@tool
async def device_info(device: str) -> dict:
    """A PC's computer name, Windows version, signed-in user, last start, addresses, and the
    version of MeshLess-pipe it runs ("pipe_version", null before 0.8.4, which first tells it)."""
    reply = await ask(device, _INFO)
    if not succeeded(reply):
        raise ToolError(reply["result"])
    named = _PIPE_VERSION.search(await server_version(device))
    return json.loads(reply["result"]) | {"pipe_version": named and named.group(1)}


@tool
async def device_power(devices: list[str], action: Action, ctx: Context, lock: LockAlone = "",
                       confirm: bool = False) -> str:
    """Reboot, shut down or put PCs to sleep, within 5 seconds.

    Reboot and shutdown close open programs. Sleep keeps them open and is real sleep, never
    hibernation; nothing here wakes a PC again, and asleep it is offline until someone wakes it.
    Refuses unless confirm=True. Someone may be working at that PC: get the user's
    explicit agreement in the conversation before ever passing confirm=True.
    """
    if not confirm:
        return f"Refused: pass confirm=True to really {action} these PCs."
    check(lock, alone=True)
    ended = await each(devices, lock, f"device_power: {action}", lambda device, _turn: power(device, action),
                       caller=caller_of(ctx))
    replies = {device: failed(str(what)) if isinstance(what, Exception) else what[0]
               for device, what in ended.items()}
    return summary(replies, f"{action} within 5 s on", "failed")
