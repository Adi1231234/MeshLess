"""run_command_as_user(show_window=True): the window it asks for, titled with the command."""

import asyncio

import pytest

from meshless_mcp import run as run_module
from meshless_mcp import spare


def test_show_asks_for_the_user_and_a_window_titled_with_the_command():
    assert spare._env(as_user=False, show=None) == {"MESHLESS_AHEAD": "1"}
    assert spare._env(as_user=True, show=None) == {"MESHLESS_AHEAD": "1", "MESHLESS_AS": "user"}
    assert spare._env(as_user=True, show="Get-Date") == {
        "MESHLESS_AHEAD": "1", "MESHLESS_AS": "user", "MESHLESS_SHOW": "1", "MESHLESS_TITLE": "Get-Date"}
    assert len(spare._env(as_user=True, show="x" * 5000)["MESHLESS_TITLE"]) == spare.TITLE_CHARS


def test_show_sends_the_command_as_the_title(monkeypatch: pytest.MonkeyPatch):
    asked = []

    async def take(_device: str, _as_user: bool, show: str | None = None):
        asked.append(show)
        raise OSError("down")
    monkeypatch.setattr(spare, "take", take)
    asyncio.run(run_module.run("pc-1", "Start-Sleep 5", 30, show=True))
    asyncio.run(run_module.run("pc-1", "whoami", 30, as_user=True))
    assert asked == ["Start-Sleep 5", None]
