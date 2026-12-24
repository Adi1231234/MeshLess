"""Restarting, shutting down or putting a PC to sleep, by the `power` action of its own pipe: the
one the site uses, so the hub's event log has it as the same `power` event."""

from typing import Literal

from . import control
from .command import Reply

Action = Literal["reboot", "shutdown", "sleep"]


async def power(device: str, action: Action) -> Reply:
    """`action` done on `device`, already confirmed: the caller asked the user."""
    name = "restart" if action == "reboot" else action
    try:
        await control.call(device, "power", {"action": name, "confirm": True})
    except (OSError, control.Refused) as error:
        return Reply(complete=False, result=str(error), exit_code=None)
    return Reply(complete=True, result="", exit_code=0)
