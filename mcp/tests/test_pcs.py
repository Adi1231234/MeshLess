"""Which computer a device is, and which PCs a call may wait for (pcs.py), with the real store of ids."""

import asyncio

import pytest
from pc_lock import Target

from meshless_mcp import pcs

GUID = "0a1b2c3d-0000-4000-8000-0123456789ab"


@pytest.fixture
def asked(monkeypatch):
    """The PCs asked for Windows' id. On the hub pc-1 is online and pc-2 is not."""
    asked = []

    async def ask(device, _command):
        asked.append(device)
        return {"complete": True, "result": GUID + "\r\n", "exit_code": 0}

    async def devices():
        return [{"id": "pc-1", "online": True}, {"id": "pc-2", "online": False}]

    monkeypatch.setattr(pcs, "ask", ask)
    monkeypatch.setattr(pcs.hub, "devices", devices)
    monkeypatch.setattr(pcs, "connected", lambda _device: False)
    monkeypatch.setattr(pcs, "_known", {})
    return asked


def test_a_pc_is_asked_who_it_is_once_and_never_again_by_any_server(asked, monkeypatch):
    first = asyncio.run(pcs.reachable(["pc-1"]))
    assert first == {"pc-1": Target(GUID, "pc-1")}
    monkeypatch.setattr(pcs, "_known", {})  # as in the next server
    assert asyncio.run(pcs.reachable(["pc-1"])) == first
    assert asked == ["pc-1"]


def test_a_pc_that_is_offline_or_unknown_fails_at_once(asked):
    found = asyncio.run(pcs.reachable(["pc-2", "pc-9"]))
    assert str(found["pc-2"]) == "could not reach pc-2: it is offline"
    assert str(found["pc-9"]) == "could not reach pc-9: the hub does not know it"
    assert asked == []


def test_a_pc_with_a_connection_open_needs_no_word_of_the_hub(asked, monkeypatch):
    async def devices():
        raise AssertionError("the hub was asked")
    monkeypatch.setattr(pcs, "connected", lambda _device: True)
    monkeypatch.setattr(pcs.hub, "devices", devices)
    assert asyncio.run(pcs.reachable(["pc-1"])) == {"pc-1": Target(GUID, "pc-1")}
    assert asked == ["pc-1"]


@pytest.mark.usefixtures("asked")
def test_a_pc_that_does_not_say_who_it_is_is_not_kept(monkeypatch):
    async def ask(*_):
        return {"complete": False, "result": "Permission denied\n", "exit_code": None}
    monkeypatch.setattr(pcs, "ask", ask)
    with pytest.raises(ConnectionError, match=r"^Permission denied$"):
        asyncio.run(pcs.targets_of(["pc-1"]))
    assert pcs._known == {}
