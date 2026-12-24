"""Runs set-keys.ps1 on a PC through its terminal, the one the site shows (docs/protocol.md, `shell`).
That needs the client token alone, so it also works where no key of this computer is let in yet."""

import asyncio
import base64
import pathlib

from meshless_mcp import forward

SET_KEYS = base64.b64encode((pathlib.Path(__file__).parent / "set-keys.ps1").read_bytes()).decode("ascii")
ANSWER_SECONDS = 60  # PowerShell starts first
DONE = b"MeshLess-typed"  # the line writes it in two parts, so its echo on the screen is not taken for it


def set_keys(key: str, remove: str = "") -> str:
    """The line that starts set-keys.ps1, which removes the key whose base64 is `remove`. It holds no
    double quote but its own two."""
    script = f"[scriptblock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('{SET_KEYS}')))"
    return ("Start-Process powershell.exe -WindowStyle Hidden \"-NoProfile -ExecutionPolicy Bypass "
            f"-Command & ({script}) -Key '{key}'{f" -Remove '{remove}'" if remove else ''}\"")


def not_run(line: str) -> str:
    """`line` as a dry run types it: read by PowerShell to its end, and not run."""
    return f"[void]{{ {line} }}"


async def typed(device: str, line: str) -> bytes:
    """Types `line` in a new terminal on `device`; returns what it shows
    once the line ran without an error."""
    shown = b""
    async with forward.stream(device, "shell") as (reader, writer):
        # In one write, so that it reaches the PC as one message: "0" and what is typed.
        writer.write(f"0{line}; if ($?) {{ 'MeshLess-' + 'typed' }}\r".encode())
        try:
            async with asyncio.timeout(ANSWER_SECONDS):
                while DONE not in shown:
                    if not (more := await reader.read(65536)):
                        raise ConnectionError("the terminal closed before the line ran")
                    shown += more
        except TimeoutError as error:
            raise ConnectionError(f"the line did not run in the terminal, which shows {shown[-500:]!r}") from error
    return shown
