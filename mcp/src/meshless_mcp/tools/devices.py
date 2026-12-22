"""Finding PCs, checking them, and powering them off, on again or to sleep."""

import json
import re

from mcp.server.mcpserver.exceptions import ToolError

from .. import hub
from ..app import tool
from ..link import server_version
from ..outcome import succeeded, summary
from ..power import Action, power
from ..run import QUICK_SECONDS, on_each, run, run_many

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
    "removing" (MeshLess is to be uninstalled from it) or "uninstalled", since "stateAt"."""
    return await hub.devices()


@tool
async def probe_devices(devices: list[str]) -> dict[str, bool]:
    """Whether each PC really answers a command right now, checked in parallel."""
    online = {d["id"] for d in await hub.devices() if d["online"]}
    replies = await run_many([d for d in devices if d in online], "1", QUICK_SECONDS)
    return {d: bool(replies.get(d, {}).get("complete")) for d in devices}


@tool
async def device_info(device: str) -> dict:
    """A PC's computer name, Windows version, signed-in user, last start, addresses, and the
    version of MeshLess-pipe it runs ("pipe_version", null before 0.8.4, which first tells it)."""
    reply = await run(device, _INFO, QUICK_SECONDS)
    if not succeeded(reply):
        raise ToolError(reply["result"])
    named = _PIPE_VERSION.search(await server_version(device))
    return json.loads(reply["result"]) | {"pipe_version": named and named.group(1)}


@tool
async def device_power(devices: list[str], action: Action, confirm: bool = False) -> str:
    """Reboot, shut down or put PCs to sleep, within 5 seconds.

    Reboot and shutdown close open programs. Sleep keeps them open and is real sleep, never
    hibernation; nothing here wakes a PC again, and asleep it is offline until someone wakes it.
    Refuses unless confirm=True. Someone may be working at that PC: get the user's
    explicit agreement in the conversation before ever passing confirm=True.
    """
    if not confirm:
        return f"Refused: pass confirm=True to really {action} these PCs."
    replies = await on_each(devices, lambda device: power(device, action))
    return summary(replies, f"{action} within 5 s on", "failed")
