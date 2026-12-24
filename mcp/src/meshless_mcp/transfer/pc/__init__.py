"""A transfer's work on the PC itself, as SYSTEM, through command.ask: hashing a file where it lies,
and packing or unpacking gzip. pkg/sftp inside MeshLess-pipe serves no hash extension
(check-file or md5-hash), so a hash over SFTP would mean moving the file.

Each op is a script here, run after sha.ps1 with the PowerShell object `$job` made of `job`; it
writes one line of JSON, which is returned.

Windows PowerShell picks [Math]::Min and Max by the first argument: an int there fails, for that
statement only, on a second one of 2 GiB or more. So the first is always a [long].
"""

import json
from pathlib import Path

from ... import command

_HERE = Path(__file__).parent
_SHA = (_HERE / "sha.ps1").read_text(encoding="utf-8")
_FLOOR_SECONDS = 60
_BYTES_A_SECOND = 20_000_000  # the slowest a PC hashes or packs a file, with room to spare


class Failed(OSError):
    """An op that did not end well on the PC; its message is what the PC said."""


async def call(device: str, op: str, job: dict, size: int) -> dict:
    """The op `op` (`<op>.ps1`) on `device` for `job`, about a file of `size` bytes."""
    literal = json.dumps(job).replace("'", "''")
    script = f"$job = ConvertFrom-Json '{literal}'\n{_SHA}\n{(_HERE / f'{op}.ps1').read_text(encoding='utf-8')}"
    reply = await command.ask(device, script, _FLOOR_SECONDS + size / _BYTES_A_SECOND)
    if reply["exit_code"] != 0:
        raise Failed(f"{op} on {device}: {reply['result'].strip()}")
    return json.loads(reply["result"].strip().splitlines()[-1])
