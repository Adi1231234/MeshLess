"""rollout leaves a PC that already runs the release alone, and never calls a PC at a release
whose SHA-256 GitHub did not publish."""

import asyncio
import json
import sys

import rollout

SHA = "ab" * 32


def rolled_out(monkeypatch, argv: list[str], statuses: dict, digest: str | None = SHA) -> tuple[int, list]:
    """main() over PCs that report `statuses`: its exit code and the PCs it updated."""
    updated = []

    async def release(_version):
        return "v1", digest

    async def run(device, *_):
        return {"complete": True, "exit_code": 0, "result": json.dumps(statuses[device])}

    async def update(device, *_):
        updated.append(device)
        return {"sha256": SHA, "service": "Running", "update": "ok"}

    async def devices():
        return [{"id": d, "connectedAt": "t0"} for d in statuses]

    async def close_all():
        pass

    monkeypatch.setattr(sys, "argv", ["rollout.py", *argv])
    for name, fake in {"release": release, "run": run, "update": update, "close_all": close_all}.items():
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
