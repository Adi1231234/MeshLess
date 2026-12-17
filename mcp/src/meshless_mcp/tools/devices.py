"""Finding PCs, checking them, and powering them off or on again."""

import json
import re
from typing import Literal

from mcp.server.mcpserver.exceptions import ToolError

from .. import hub
from ..app import tool
from ..link import server_version
from ..outcome import succeeded, summary
from ..run import QUICK_SECONDS, run, run_many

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
_POWER = {"reboot": "shutdown.exe /r /t 5 /f", "shutdown": "shutdown.exe /s /t 5 /f"}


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
async def device_power(devices: list[str], action: Literal["reboot", "shutdown"],
                       confirm: bool = False) -> str:
    """Reboot or shut down PCs, 5 seconds from now, closing open programs.

    Refuses unless confirm=True. Someone may be working at that PC: get the user's
    explicit agreement in the conversation before ever passing confirm=True.
    """
    if not confirm:
        return "Refused: pass confirm=True to really reboot or shut down these PCs."
    replies = await run_many(devices, _POWER[action], QUICK_SECONDS)
    return summary(replies, f"{action} in 5 s on", "failed")
