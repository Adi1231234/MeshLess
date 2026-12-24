"""set-keys.ps1, started by the line typed on a PC, with the install's own helpers and a stand-in
for the service. Windows only: it is Windows PowerShell 5.1."""

import json
import os
import pathlib
import shutil
import subprocess
import sys

import pytest
import terminal
from public_key import blob
from test_public_key import key

pytestmark = [pytest.mark.windows, pytest.mark.skipif(sys.platform != "win32", reason="Windows PowerShell 5.1")]
INSTALL = pathlib.Path(__file__).parent.parent.parent / "install"
SERVICE = """
function Write-Did($did) { Add-Content "$env:ProgramData\\did.txt" $did }
function Stop-PipeService { Write-Did "stopped with $(@((Read-PipeConfig).admin_keys).Count) keys"; STOP }
function Start-Service($Name) { Write-Did "started $Name" }
"""
NEW, LOST = key("new"), key("lost", "laptop")
BACKUP = "no-pty " + key("backup", "a yubikey", "sk-ssh-ed25519@openssh.com")  # with an option


def after(tmp_path, before: dict, line: str, stop: str = "") -> tuple[dict, list[str]]:
    """pipe.json and what was done to the service, once `line` ran on a PC with the config `before`."""
    programs, data = tmp_path / "MeshLess", tmp_path / "data"
    programs.mkdir()
    (data / "MeshLess").mkdir(parents=True)
    for part in "lib.ps1", "pipe.ps1":
        shutil.copy(INSTALL / part, programs)
    (programs / "service.ps1").write_text(SERVICE.replace("STOP", stop))
    config, did = data / "MeshLess" / "pipe.json", data / "did.txt"
    config.write_text(json.dumps(before, ensure_ascii=False), encoding="utf-8")
    # Windows gives each new 64-bit process its ProgramFiles from ProgramW6432.
    places = {"ProgramFiles": str(tmp_path), "ProgramW6432": str(tmp_path), "ProgramData": str(data)}
    subprocess.run(["powershell.exe", "-NoProfile", "-Command", line], check=True, timeout=60, env=os.environ | places)
    return json.loads(config.read_bytes()), did.read_text().splitlines() if did.exists() else []


@pytest.mark.parametrize(("before", "lost", "keys"), [
    ([LOST, BACKUP], "", [LOST, BACKUP, NEW]), ([LOST, BACKUP, NEW], LOST, [BACKUP, NEW]),
    ([LOST, f"{NEW} mine", LOST.split(" laptop")[0]], LOST, [f"{NEW} mine"]), ([LOST], LOST, [NEW]),
    ([BACKUP, NEW], LOST, [BACKUP, NEW]), (None, "", [NEW])])
def test_only_the_named_key_goes_the_rest_stays_and_the_service_restarts(tmp_path, before, lost, keys):
    rest = {"hub": "https://hub.example", "name": "שלום"}
    config, did = after(tmp_path, rest | ({"admin_keys": before} if before else {}),
                        terminal.set_keys(NEW, blob(lost)) + " -Wait")
    assert config == rest | {"admin_keys": keys}
    assert did == [f"stopped with {len(keys)} keys", "started MeshLess-pipe"]


def test_the_service_is_started_though_its_stop_failed(tmp_path):
    _, did = after(tmp_path, {"hub": "h"}, terminal.set_keys(NEW) + " -Wait", "throw 'no'")
    assert did[-1] == "started MeshLess-pipe"


def test_the_dry_runs_line_runs_nothing(tmp_path):
    before = {"hub": "h", "admin_keys": [LOST]}
    line = terminal.not_run(terminal.set_keys(NEW, blob(LOST)) + " -Wait")
    assert after(tmp_path, before, line) == (before, [])
