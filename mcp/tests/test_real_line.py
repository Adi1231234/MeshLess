"""The tools with the real line of pc_lock (Windows only), in a file of the test's own."""

import asyncio
import sys

import pytest
from pc_lock import Target, hold, remember

from meshless_mcp import following, hub, pcs, turns
from meshless_mcp.tools.devices import list_devices

pytestmark = [pytest.mark.windows,
              pytest.mark.skipif(sys.platform != "win32", reason="pc_lock works on Windows only")]


def test_list_devices_says_who_uses_a_pc(monkeypatch):
    async def devices():
        return [{"id": "pc-1", "online": True}, {"id": "pc-2", "online": True}]
    monkeypatch.setattr(hub, "devices", devices)

    async def go():
        await remember(pcs.SYSTEM, "pc-1", "machine-1", "PC-1")
        async with hold(pcs.SYSTEM, [Target("machine-1", "PC-1")], "timing the installer"):
            return await list_devices()

    used, free = asyncio.run(go())
    assert "timing the installer" in used["in_use"]
    assert free == {"id": "pc-2", "online": True, "in_use": None}


@pytest.fixture
def one_pc(monkeypatch):
    async def reachable(devices):
        return {device: Target("machine-1", device) for device in devices}
    monkeypatch.setattr(turns, "reachable", reachable)


@pytest.mark.usefixtures("one_pc")
def test_a_script_waits_for_what_its_own_command_left_without_any_server(monkeypatch):
    class Runs:
        async def wait(self, ref):
            return 0, f"{ref} is over"
    monkeypatch.setattr(following, "Runs", Runs)

    async def leaves(_device, turn):
        turn.over(["setup.exe (12)"])

    async def go():
        await turns.each(["pc-1"], "alone", "first", leaves, ref=lambda _device: "pc-1 run-1")
        return await turns.each(["pc-1"], "alone", "second", leaves)

    assert asyncio.run(asyncio.wait_for(go(), 20))["pc-1"][1]["running"] is None


@pytest.mark.usefixtures("one_pc")
def test_a_command_that_needs_the_pc_alone_waits_for_the_one_there():
    events: list[str] = []

    async def one(name: str, lock: str, there: asyncio.Event) -> None:
        async def work(_device, turn):
            events.append(f"{name} in")
            there.set()
            await asyncio.sleep(0.2)
            events.append(f"{name} out")
            turn.over()
        await turns.each(["pc-1"], lock, name, work)

    async def go():
        there = asyncio.Event()

        async def second():
            await there.wait()
            await one("second", "shared", asyncio.Event())
        await asyncio.wait_for(asyncio.gather(one("first", "alone", there), second()), 20)

    asyncio.run(go())
    assert events == ["first in", "first out", "second in", "second out"]
