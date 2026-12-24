"""rollout's wait for an update: a cut call is made again only after the hub says the PC is back."""

import asyncio
import json

import httpx2
import pytest
import rollout

CUT = {"complete": False, "result": "connection lost", "exit_code": None}
STATUS = {"version": "v1", "sha256": "ab", "service": "Running", "update": "ok"}
REPORTED = {"complete": True, "result": json.dumps(STATUS), "exit_code": 0}


def wait_with(monkeypatch, replies: list[dict], connections: list[str | None]) -> tuple[dict, list]:
    """until_reported against calls that answer `replies` and a hub that answers `connections`;
    what it returned, and what it asked the hub."""
    asked = []

    async def run(*_, **_how):
        return replies.pop(0)

    async def connected(device, since, _wait):
        asked.append((device, since))
        return connections.pop(0)

    monkeypatch.setattr(rollout, "run", run)
    monkeypatch.setattr(rollout.hub, "connected", connected)
    return asyncio.run(rollout.until_reported("pc-1", "t0", "h1")), asked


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


def test_a_hub_failure_while_waiting_is_that_pcs_report_not_the_end_of_the_tool(monkeypatch):
    async def run(*_, **_how):
        return CUT

    async def connected(*_):
        raise httpx2.ConnectError("the hub is out of reach")
    monkeypatch.setattr(rollout, "run", run)
    monkeypatch.setattr(rollout.hub, "connected", connected)
    report = asyncio.run(rollout.until_reported("pc-1", "t0", "h1"))
    assert "the hub is out of reach" in report["error"]


def test_the_pc_is_told_the_releases_sha256_so_it_need_not_ask_github():
    assert f"-Version v1 -Sha256 {'ab' * 32} -Result" in rollout.launch_command("v1", "v1", "ab" * 32)
    # Without it the installer finds out itself.
    assert "-Version v1 -Result" in rollout.launch_command("v1", "v1", None)


def test_the_update_goes_on_also_when_the_tool_is_stopped(monkeypatch):
    told = []

    async def run(_device, command, _wait, **how):
        told.append((command, how))
        return {"complete": True, "result": "4711", "exit_code": 0}

    async def until_reported(*_):
        return STATUS
    monkeypatch.setattr(rollout, "run", run)
    monkeypatch.setattr(rollout, "until_reported", until_reported)
    assert asyncio.run(rollout.update("pc-1", "launch it", "t0", "h1")) == STATUS
    assert told == [("launch it", {"lock": "h1", "background": "until_done", "detach": False})]


def test_a_tag_with_no_release_ends_with_a_clear_message(monkeypatch):
    async def get(_self, url):
        return httpx2.Response(404, request=httpx2.Request("GET", url))
    monkeypatch.setattr(httpx2.AsyncClient, "get", get)
    with pytest.raises(SystemExit, match=r"has no release v9\.9\.9"):
        asyncio.run(rollout.release("v9.9.9"))
