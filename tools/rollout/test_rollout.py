"""rollout's wait for an update: a cut call is made again only after the hub says the PC is back."""

import asyncio
import json

import rollout

CUT = {"complete": False, "result": "connection lost", "exit_code": None}
STATUS = {"version": "v1", "sha256": "ab", "service": "Running", "update": "ok"}
REPORTED = {"complete": True, "result": json.dumps(STATUS), "exit_code": 0}


def wait_with(monkeypatch, replies: list[dict], connections: list[str | None]) -> tuple[dict, list]:
    """until_reported against calls that answer `replies` and a hub that answers `connections`;
    what it returned, and what it asked the hub."""
    asked = []

    async def run(*_):
        return replies.pop(0)

    async def connected(device, since, _wait):
        asked.append((device, since))
        return connections.pop(0)

    monkeypatch.setattr(rollout, "run", run)
    monkeypatch.setattr(rollout.hub, "connected", connected)
    return asyncio.run(rollout.until_reported("pc-1", "t0")), asked


def test_a_report_ends_the_wait_without_asking_the_hub(monkeypatch):
    assert wait_with(monkeypatch, [REPORTED], []) == (STATUS, [])


def test_a_cut_call_is_made_again_once_the_pc_has_connected_anew(monkeypatch):
    report, asked = wait_with(monkeypatch, [CUT, CUT, REPORTED], ["t1", "t2"])
    assert report == STATUS
    assert asked == [("pc-1", "t0"), ("pc-1", "t1")]  # each wait is for a connection newer than the last


def test_a_pc_that_does_not_come_back_ends_in_an_error(monkeypatch):
    report, asked = wait_with(monkeypatch, [CUT], [None])
    assert "did not connect to the hub again" in report["error"]
    assert asked == [("pc-1", "t0")]
