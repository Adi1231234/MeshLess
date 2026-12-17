"""What device_power runs on a PC for each action, all 5 seconds from now so the command ends
first and its reply comes back."""

import pathlib
from typing import Literal

Action = Literal["reboot", "shutdown", "sleep"]

COMMANDS: dict[str, str] = {
    "reboot": "shutdown.exe /r /t 5 /f",
    "shutdown": "shutdown.exe /s /t 5 /f",
    "sleep": (pathlib.Path(__file__).parent / "sleep.ps1").read_text(encoding="utf-8"),
}
