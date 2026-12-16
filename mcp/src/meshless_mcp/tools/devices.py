"""Finding PCs, checking them, and powering them off or on again."""

import json
from typing import Literal

from .. import hub
from ..app import mcp
from ..run import run, run_many

PROBE_SECONDS = 30
_INFO = """\
$os = Get-CimInstance Win32_OperatingSystem
[ordered]@{
  computer_name = $env:COMPUTERNAME
  os = "$($os.Caption) $($os.Version)"
  user = (Get-CimInstance Win32_ComputerSystem).UserName
  up_since = $os.LastBootUpTime.ToString('s')
  addresses = @(Get-NetIPAddress | Where-Object { $_.PrefixOrigin -ne 'WellKnown' -and $_.AddressState -eq 'Preferred' } | ForEach-Object IPAddress)
} | ConvertTo-Json
"""
_POWER = {"reboot": "shutdown.exe /r /t 5 /f", "shutdown": "shutdown.exe /s /t 5 /f"}


@mcp.tool()
async def list_devices() -> list[dict]:
    """Every PC: its "id" (pass it to the other tools), its "name", and whether it is
    "online" (its pipe is connected to the hub right now)."""
    return await hub.devices()


@mcp.tool()
async def probe_devices(devices: list[str]) -> dict[str, bool]:
    """Whether each PC really answers a command right now, checked in parallel."""
    online = {d["id"] for d in await hub.devices() if d["online"]}
    replies = await run_many([d for d in devices if d in online], "1", PROBE_SECONDS)
    return {d: bool(replies.get(d, {}).get("complete")) for d in devices}


@mcp.tool()
async def device_info(device: str) -> dict:
    """A PC's computer name, Windows version, signed-in user, last start and addresses."""
    reply = await run(device, _INFO, PROBE_SECONDS)
    if not (reply["complete"] and reply["exit_code"] == 0):
        raise RuntimeError(reply["result"])
    return json.loads(reply["result"])


@mcp.tool()
async def device_power(devices: list[str], action: Literal["reboot", "shutdown"],
                       confirm: bool = False) -> str:
    """Reboot or shut down PCs, 5 seconds from now, closing open programs.

    Refuses unless confirm=True. Someone may be working at that PC: get the user's
    explicit agreement in the conversation before ever passing confirm=True.
    """
    if not confirm:
        return "Refused: pass confirm=True to really reboot or shut down these PCs."
    replies = await run_many(devices, _POWER[action], PROBE_SECONDS)
    sent = [d for d, r in replies.items() if r["complete"] and r["exit_code"] == 0]
    failed = {d: r["result"] for d, r in replies.items() if d not in sent}
    return f"{action} in 5 s on {sent}" + (f"; failed: {failed}" if failed else "")
