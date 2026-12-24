"""The order of a key's replacement, against PCs here that let in the keys they hold."""

import asyncio
import json
import re
import sys
from types import SimpleNamespace

import httpx2
import pytest
import replace_key

from meshless_mcp import in_turn

NEW, OLD = "ssh-ed25519 new", "ssh-ed25519 old"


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
        key, only = re.search(r"-Key '([^']+)'( -Only)?", line).groups()
        self.did.append("only" if only else "add")
        self.keys = [key] if only else [*self.keys, key]


def replace(monkeypatch, pcs: dict[str, PC], *options: str) -> int:
    async def run(device, _command, _timeout):
        pc = pcs[device]
        if not pc.signs_in():
            return {"complete": False, "result": "Permission denied", "exit_code": None}
        pc.did.append("signed in")
        return {"complete": True, "result": json.dumps({"keys": pc.keys, "applied": True}), "exit_code": 0}

    async def typed(device, line):
        pcs[device].typed(line)

    async def devices():
        return [{"id": i, "online": pc.online, "state": None, "connectedAt": "t0"} for i, pc in pcs.items()]

    async def connected(device, since, _wait):
        assert since == "t0"
        return "t1" if pcs[device].returns else None

    fakes = {"run": run, "typed": typed, "public_key": lambda: NEW, "config": lambda: SimpleNamespace(key="key")}
    for name, fake in fakes.items():
        monkeypatch.setattr(replace_key, name, fake)
    monkeypatch.setattr(in_turn.hub, "devices", devices)
    monkeypatch.setattr(in_turn.hub, "connected", connected)
    monkeypatch.setattr(sys, "argv", ["replace_key.py", "--all", *options])
    return asyncio.run(replace_key.main())


def test_the_old_key_goes_only_after_a_sign_in_with_the_new_one(monkeypatch):
    pcs = {"pc-1": PC(OLD), "pc-2": PC(OLD, NEW)}
    assert replace(monkeypatch, pcs) == 0
    assert pcs["pc-1"].did == ["add", "signed in", "only", "signed in"]
    assert pcs["pc-2"].did == ["signed in", "only", "signed in"]
    assert pcs["pc-1"].keys == pcs["pc-2"].keys == [NEW]


def test_a_new_key_that_does_not_sign_in_leaves_the_old_one_and_the_next_pcs_alone(monkeypatch, capsys):
    pcs = {"pc-1": PC(OLD, refuses=True), "pc-2": PC(OLD)}
    assert replace(monkeypatch, pcs) == 1
    assert pcs["pc-1"].keys == [OLD, NEW] and pcs["pc-2"].did == []
    out = capsys.readouterr().out
    assert "does not sign in" in out and out.endswith("not done: pc-1, pc-2\n")


def test_a_pc_that_does_not_come_back_stops_the_tool_with_its_old_key_kept(monkeypatch, capsys):
    pcs = {"pc-1": PC(OLD, returns=False), "pc-2": PC(OLD)}
    assert replace(monkeypatch, pcs) == 1
    assert OLD in pcs["pc-1"].keys and pcs["pc-2"].did == []
    assert "did not connect to the hub again" in capsys.readouterr().out


def test_a_second_run_does_the_pc_that_was_offline_and_harms_none(monkeypatch, capsys):
    pcs = {"pc-1": PC(OLD), "pc-2": PC(OLD, online=False)}
    assert replace(monkeypatch, pcs) == 1
    assert "offline, not done: pc-2" in capsys.readouterr().out
    pcs["pc-2"].online = True
    assert replace(monkeypatch, pcs) == 0
    assert pcs["pc-1"].keys == pcs["pc-2"].keys == [NEW]


def test_a_dry_run_changes_nothing_and_names_what_would_go(monkeypatch, capsys):
    pcs = {"pc-1": PC(OLD), "pc-2": PC(OLD, NEW)}
    assert replace(monkeypatch, pcs, "--dry-run") == 0
    assert (pcs["pc-1"].keys, pcs["pc-2"].keys) == ([OLD], [OLD, NEW])
    assert (pcs["pc-1"].did, pcs["pc-2"].did) == (["looked"], ["signed in", "looked"])
    out = capsys.readouterr().out
    assert "pc-1: would add the key" in out and f'remove ["{OLD}"]' in out


@pytest.mark.parametrize("error", [ConnectionError("could not reach pc-1"), httpx2.ConnectError("no hub")])
def test_an_error_on_a_pc_is_its_report_and_ends_the_tool(monkeypatch, capsys, error):
    pcs = {"pc-1": PC(OLD), "pc-2": PC(OLD)}

    def fails(_line):
        raise error
    pcs["pc-1"].typed = fails
    assert replace(monkeypatch, pcs) == 1
    assert f"pc-1: {error}" in capsys.readouterr().out and pcs["pc-2"].did == []
