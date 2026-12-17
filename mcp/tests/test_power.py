"""device_power as the model calls it: the confirm gate, and what each action runs on a PC."""

import asyncio

from mcp.client.client import Client

from meshless_mcp import tools  # noqa: F401  importing registers the tools
from meshless_mcp.app import mcp
from meshless_mcp.power import COMMANDS
from meshless_mcp.tools import devices

OK = {"complete": True, "exit_code": 0, "result": ""}


def _call(monkeypatch, **arguments) -> tuple[str, list]:
    sent = []

    async def run_many(ids, command, timeout):
        sent.append((ids, command, timeout))
        return dict.fromkeys(ids, OK)
    monkeypatch.setattr(devices, "run_many", run_many)

    async def call():
        async with Client(mcp) as client:
            return await client.call_tool("device_power", {"devices": ["pc-1", "pc-2"], **arguments})
    return asyncio.run(call()).content[0].text, sent


def test_without_confirm_nothing_is_sent(monkeypatch):
    text, sent = _call(monkeypatch, action="sleep")
    assert text == "Refused: pass confirm=True to really sleep these PCs."
    assert sent == []


def test_each_action_runs_its_command_and_says_where(monkeypatch):
    for action in ("reboot", "shutdown", "sleep"):
        text, sent = _call(monkeypatch, action=action, confirm=True)
        assert text == f"{action} in 5 s on pc-1, pc-2"
        assert sent[0][:2] == (["pc-1", "pc-2"], COMMANDS[action])


def test_sleep_is_sleep_not_hibernation():
    sleep = COMMANDS["sleep"]
    assert "SetSuspendState(0, 0, 0)" in sleep  # bHibernate, bForce, bWakeupEventsDisabled: all false
    assert "RtlAdjustPrivilege(19, 1, 0" in sleep  # SeShutdownPrivilege, which SYSTEM holds disabled
    assert "Start-Sleep -Seconds 5" in sleep
