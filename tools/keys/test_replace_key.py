"""The order of a key's replacement, against PCs here that let in the keys they hold."""

import asyncio
import json
import re
import sys
from contextlib import asynccontextmanager
from types import SimpleNamespace

import httpx2
import pytest
import replace_key
from public_key import blob, fingerprint
from test_public_key import key

from meshless_mcp import in_turn

NEW, LOST, BACKUP = key("new"), key("lost", "laptop"), key("backup", "yubikey", "sk-ssh-ed25519@openssh.com")


class PC:
    """Does what set-keys.ps1 would. It `refuses` this computer's key even when it holds it, and
    `returns` to the hub after a restart."""

    def __init__(self, *keys: str, online: bool = True, refuses: bool = False, returns: bool = True):
        self.keys, self.online, self.refuses, self.returns = list(keys), online, refuses, returns
        self.did = []

    def signs_in(self) -> bool:
        return NEW in self.keys and not self.refuses

    def typed(self, line: str) -> None:
        if line.startswith("[void]{"):
            self.did.append("looked")
            return
        added, _, removed = re.search(r"-Key '([^']+)'( -Remove '(.+)')?", line).groups()
        self.did.append("remove" if removed else "set")
        self.keys = [k for k in self.keys if blob(k) != removed]
        self.keys += [added] if added not in self.keys else []


def replace(monkeypatch, pcs: dict[str, PC], *options: str, remove: str = LOST) -> int:
    async def run(device, _command, _timeout, *, lock):
        assert lock == ("shared" if "--dry-run" in options else "h1")
        pc = pcs[device]
        if not pc.signs_in():
            return {"complete": False, "result": "Permission denied", "exit_code": None}
        pc.did.append("signed in")
        return {"complete": True, "result": json.dumps({"applied": True}), "exit_code": 0}

    async def typed(device, line):
        pcs[device].typed(line)

    async def admin_keys(device):
        return list(pcs[device].keys)

    async def devices():
        return [{"id": i, "online": pc.online, "state": None, "connectedAt": "t0"} for i, pc in pcs.items()]

    async def connected(device, since, _wait):
        assert since == "t0"
        return "t1" if pcs[device].returns else None

    async def targets(devices):
        return devices

    @asynccontextmanager
    async def hold(*_):
        yield "h1"

    fakes = {"targets": targets, "run": run, "typed": typed, "admin_keys": admin_keys, "own_key": lambda: NEW,
             "config": lambda: SimpleNamespace(key="key")}
    for name, fake in fakes.items():
        monkeypatch.setattr(replace_key, name, fake)
    monkeypatch.setattr(in_turn, "hold", hold)
    monkeypatch.setattr(in_turn, "followed", lambda walk: walk)
    monkeypatch.setattr(in_turn.hub, "devices", devices)
    monkeypatch.setattr(in_turn.hub, "connected", connected)
    named = ["--remove", fingerprint(remove)] if remove else []
    monkeypatch.setattr(sys, "argv", ["replace_key.py", "--all", *named, *options])
    return asyncio.run(replace_key.main())


def test_only_the_named_key_goes_and_only_after_a_sign_in_with_the_new_one(monkeypatch, capsys):
    pcs = {"pc-1": PC(LOST, BACKUP), "pc-2": PC(LOST, BACKUP, NEW)}
    assert replace(monkeypatch, pcs) == 0
    assert pcs["pc-1"].did == ["set", "signed in", "remove", "signed in"]
    assert pcs["pc-2"].did == ["signed in", "remove", "signed in"]
    assert pcs["pc-1"].keys == pcs["pc-2"].keys == [BACKUP, NEW]
    assert f"pc-1: {fingerprint(BACKUP)} sk-ssh-ed25519@openssh.com (yubikey): stays" in capsys.readouterr().out


def test_a_new_key_that_does_not_sign_in_leaves_the_old_one_and_the_next_pcs_alone(monkeypatch, capsys):
    pcs = {"pc-1": PC(LOST, refuses=True), "pc-2": PC(LOST)}
    assert replace(monkeypatch, pcs) == 1
    assert pcs["pc-1"].keys == [LOST, NEW] and pcs["pc-2"].did == []
    out = capsys.readouterr().out
    assert "yet it does not sign in" in out and out.endswith("not done: pc-1, pc-2\n")


def test_a_pc_that_does_not_come_back_stops_the_tool_with_its_old_key_kept(monkeypatch, capsys):
    pcs = {"pc-1": PC(LOST, returns=False), "pc-2": PC(LOST)}
    assert replace(monkeypatch, pcs) == 1
    assert LOST in pcs["pc-1"].keys and pcs["pc-2"].did == []
    assert "did not connect to the hub again" in capsys.readouterr().out


def test_a_second_run_does_the_pc_that_was_offline_and_harms_none(monkeypatch, capsys):
    pcs = {"pc-1": PC(LOST), "pc-2": PC(LOST, online=False)}
    assert replace(monkeypatch, pcs) == 1
    assert "offline, not done: pc-2" in capsys.readouterr().out
    pcs["pc-2"].online = True
    assert replace(monkeypatch, pcs) == 0
    assert pcs["pc-1"].keys == pcs["pc-2"].keys == [NEW]
    assert "pc-1: the key to remove is not there" in capsys.readouterr().out


def test_a_dry_run_changes_nothing_and_names_every_key_though_the_new_one_does_not_sign_in(monkeypatch, capsys):
    pcs = {"pc-1": PC(LOST, BACKUP)}
    assert replace(monkeypatch, pcs, "--dry-run") == 0
    assert (pcs["pc-1"].keys, pcs["pc-1"].did) == ([LOST, BACKUP], ["looked"])
    assert capsys.readouterr().out.splitlines()[1:] == [
        f"pc-1: {fingerprint(LOST)} ssh-ed25519 (laptop): goes",
        f"pc-1: {fingerprint(BACKUP)} sk-ssh-ed25519@openssh.com (yubikey): stays",
        f"pc-1: {fingerprint(NEW)} ssh-ed25519 (no comment) of this computer: is added",
        "pc-1: this computer's key does not sign in: Permission denied",
        "pc-1: would add this computer's key, sign in with it, and only then remove the one that goes "
        "and restart the service"]


def test_without_a_named_key_a_dry_run_lists_the_keys_and_a_real_run_ends_at_once(monkeypatch, capsys):
    pcs = {"pc-1": PC(LOST, NEW)}
    assert replace(monkeypatch, pcs, "--dry-run", remove="") == 0
    assert "(laptop): stays" in capsys.readouterr().out
    for refused in "", NEW:  # none, and this computer's own
        with pytest.raises(SystemExit):
            replace(monkeypatch, pcs, remove=refused)
    assert pcs["pc-1"].keys == [LOST, NEW]


@pytest.mark.parametrize("error", [ConnectionError("could not reach pc-1"), httpx2.ConnectError("no hub")])
def test_an_error_on_a_pc_is_its_report_and_ends_the_tool(monkeypatch, capsys, error):
    pcs = {"pc-1": PC(LOST), "pc-2": PC(LOST)}

    def fails(_line):
        raise error
    pcs["pc-1"].typed = fails
    assert replace(monkeypatch, pcs) == 1
    assert f"pc-1: {error}" in capsys.readouterr().out and pcs["pc-2"].did == []
