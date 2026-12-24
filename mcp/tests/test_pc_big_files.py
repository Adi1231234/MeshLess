"""The scripts of transfer/pc/ with sizes over 2 GiB, which do not fit an int: a hash that failed
there had an identical big file sent again and a cut one start from byte 0. No big file is needed:
a count past the end of a small one goes through the same sums."""

import asyncio
import hashlib
import re
import subprocess
import sys
from pathlib import Path

import pytest

from meshless_mcp.transfer import pc

DATA = b"a small file" * 1000


@pytest.mark.windows
@pytest.mark.skipif(sys.platform != "win32", reason="Windows PowerShell 5.1")
@pytest.mark.parametrize("count", [1 << 31, 5 << 30])
def test_a_hash_of_more_bytes_than_an_int_holds(tmp_path, monkeypatch, count):
    async def here(_device: str, script: str, timeout: float) -> dict:
        (tmp_path / "op.ps1").write_text(script, encoding="utf-8")
        shell = ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(tmp_path / "op.ps1")]
        done = await asyncio.to_thread(subprocess.run, shell, capture_output=True, text=True, timeout=timeout)
        return {"exit_code": done.returncode, "result": done.stdout + done.stderr}
    monkeypatch.setattr(pc.command, "ask", here)
    (tmp_path / "part").write_bytes(DATA)
    job = {"target": "", "sha": None, "part": str(tmp_path / "part"), "count": count}
    told = asyncio.run(pc.call("pc-1", "check", job, len(DATA)))
    assert told == {"same": False, "prefix": hashlib.sha256(DATA).hexdigest()}


def test_every_min_and_max_starts_with_a_long():
    scripts = "".join(p.read_text(encoding="utf-8") for p in Path(pc.__file__).parent.glob("*.ps1"))
    firsts = re.findall(r"\[Math\]::(?:Min|Max)\((.{6})", scripts)
    assert firsts and set(firsts) == {"[long]"}
