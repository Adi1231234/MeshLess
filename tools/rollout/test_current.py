"""rollout leaves a PC that already runs the release alone, and never calls a PC at a release
whose SHA-256 GitHub did not publish."""

import asyncio
import json
import re
import sys
from contextlib import asynccontextmanager
from functools import partial

import rollout

from meshless_mcp import in_turn

SHA = "ab" * 32


def rolled_out(monkeypatch, argv: list[str], statuses: dict, digest: str | None = SHA,
               ends: str = "ok", **fakes) -> tuple[int, list]:
    """main() over online PCs that report `statuses`: its exit code and the PCs it updated."""
    updated = []

    async def release(_version):
        return "v1", digest

    async def run(device, *_, lock):
        assert lock == ("shared" if "--dry-run" in argv else "h1")
        return {"complete": True, "exit_code": 0, "result": json.dumps(statuses[device])}

    async def update(device, *_):
        updated.append(device)
        return {"sha256": SHA, "service": "Running", "update": ends}

    async def devices():
        return [{"id": d, "connectedAt": "t0", "online": True, "state": None} for d in statuses]

    async def behind(*_):  # test_hub_release.py
        return None

    async def targets(devices):
        return devices

    @asynccontextmanager
    async def hold(*_):
        yield "h1"

    monkeypatch.setattr(in_turn, "hold", hold)
    monkeypatch.setattr(in_turn, "followed", lambda walk: walk)
    monkeypatch.setattr(rollout, "in_turn", partial(in_turn.in_turn, targets=targets))
    monkeypatch.setattr(sys, "argv", ["rollout.py", *argv])
    for name, fake in {"release": release, "run": run, "update": update, "behind": behind, **fakes}.items():
        monkeypatch.setattr(rollout, name, fake)
    monkeypatch.setattr(rollout.hub, "devices", devices)
    code = asyncio.run(rollout.main())
    return code, updated


def test_a_pc_at_the_release_with_its_service_running_is_not_reinstalled(monkeypatch, capsys):
    statuses = {"pc-1": {"sha256": SHA, "service": "Running"}, "pc-2": {"sha256": "cd", "service": "Running"},
                "pc-3": {"sha256": SHA, "service": "Stopped"}}
    code, updated = rolled_out(monkeypatch, ["pc-1", "pc-2", "pc-3"], statuses)
    assert updated == ["pc-2", "pc-3"]
    assert '"skipped": "already at v1"' in capsys.readouterr().out
    assert code == 0


def test_force_reinstalls_a_pc_at_the_release(monkeypatch):
    statuses = {"pc-1": {"sha256": SHA, "service": "Running"}}
    assert rolled_out(monkeypatch, ["--force", "pc-1"], statuses)[1] == ["pc-1"]


def test_with_no_published_sha256_nothing_counts_as_at_the_release(monkeypatch, capsys):
    statuses = {"pc-1": {"error": "the PC did not answer"}}
    code, _ = rolled_out(monkeypatch, ["--dry-run", "pc-1"], statuses, digest=None)
    assert '"at_release": false' in capsys.readouterr().out
    assert code == 1


def test_all_updates_every_pc_up_to_the_first_whose_update_fails(monkeypatch, capsys):
    statuses = {"pc-1": {"sha256": "cd", "service": "Running"}, "pc-2": {"sha256": "cd", "service": "Running"}}
    assert rolled_out(monkeypatch, ["--all"], statuses) == (0, ["pc-1", "pc-2"])
    assert rolled_out(monkeypatch, ["--all"], statuses, ends="failed: no disk space") == (1, ["pc-1"])
    assert capsys.readouterr().out.endswith("\nnot done: pc-1, pc-2\n")


def test_the_install_scripts_are_the_releases_own_unless_a_ref_is_given(monkeypatch):
    refs = []

    async def update(_device, launch, *_):
        refs.append(re.search(r"-Ref (\S+)", launch)[1])
        return {"sha256": SHA, "service": "Running", "update": "ok"}
    statuses = {"pc-1": {"sha256": "cd", "service": "Running"}, "pc-2": {"sha256": "cd", "service": "Running"}}
    for argv in ["--all"], ["--ref", "my-branch", "pc-1"]:
        assert rolled_out(monkeypatch, argv, statuses, update=update)[0] == 0
    assert refs == ["v1", "v1", "my-branch"]
