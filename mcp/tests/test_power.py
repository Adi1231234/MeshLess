"""device_power as the model calls it: the confirm gate, what each action asks a PC, and what is
told when it was not done. The PCs are fakes: no test may reach a real one."""

import asyncio

import pytest
from mcp.client.client import Client

from meshless_mcp import control, tools  # noqa: F401  importing registers the tools
from meshless_mcp.app import mcp

pytestmark = pytest.mark.usefixtures("line")


def _call(monkeypatch, failing: dict[str, Exception], **arguments) -> tuple[str, list]:
    sent = []

    async def call(device, method, params):
        sent.append((device, method, params))
        if device in failing:
            raise failing[device]
        return {"action": params["action"], "user": "", "seconds": 5}
    monkeypatch.setattr(control, "call", call)

    async def ask():
        async with Client(mcp) as client:
            return await client.call_tool("device_power", {"devices": ["pc-1", "pc-2", "pc-1"], **arguments})
    return asyncio.run(ask()).content[0].text, sent


def test_without_confirm_nothing_is_sent(monkeypatch):
    text, sent = _call(monkeypatch, {}, action="sleep")
    assert text == "Refused: pass confirm=True to really sleep these PCs."
    assert sent == []


@pytest.mark.parametrize(("action", "asked"), [("reboot", "restart"), ("shutdown", "shutdown"), ("sleep", "sleep")])
def test_each_action_asks_each_pc_once_for_the_pipes_own(monkeypatch, action, asked):
    text, sent = _call(monkeypatch, {}, action=action, lock="alone", confirm=True)
    assert text == f"{action} within 5 s on pc-1, pc-2"
    assert sent == [(pc, "power", {"action": asked, "confirm": True}) for pc in ("pc-1", "pc-2")]


@pytest.mark.parametrize("error", [control.Refused("access is denied"), ConnectionError("could not reach pc-2: gone")])
def test_a_pc_where_it_failed_is_told_with_why(monkeypatch, error):
    text, _ = _call(monkeypatch, {"pc-2": error}, action="reboot", lock="alone", confirm=True)
    assert text == f"reboot within 5 s on pc-1; failed on pc-2 ({error})"


@pytest.mark.parametrize("lock", ["shared", ""])
def test_it_is_refused_beside_others(monkeypatch, line, lock):
    text, sent = _call(monkeypatch, {}, action="reboot", lock=lock, confirm=True)
    assert "alone" in text and sent == [] and line.asked == []
