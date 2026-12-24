"""run_command_as_user(show_window=True): the window it asks for, titled with the command."""

import asyncio

import pytest

from meshless_mcp import run, spare

USER = {"MESHLESS_AHEAD": "1", "MESHLESS_AS": "user", "MESHLESS_RUN": "r"}


def test_show_asks_for_the_user_and_a_window_titled_with_the_command():
    assert spare._env(False, "r") == {"MESHLESS_AHEAD": "1", "MESHLESS_RUN": "r"}
    assert spare._env(True, "r") == USER
    assert spare._env(True, "r", "Get-Date") == {**USER, "MESHLESS_SHOW": "1", "MESHLESS_TITLE": "Get-Date"}
    assert len(spare._env(True, "r", "x" * 5000)["MESHLESS_TITLE"]) == spare.TITLE_CHARS


def test_only_a_command_that_goes_on_by_itself_asks_for_that():
    assert spare._env(True, "r", detach=True) == {**USER, "MESHLESS_DETACH": "1"}


@pytest.mark.usefixtures("line")
def test_show_sends_the_command_as_the_title(monkeypatch: pytest.MonkeyPatch):
    asked = []

    async def fresh(_device, as_user, _run, show=None, _detach=False):
        asked.append((as_user, show))
        raise OSError("down")
    monkeypatch.setattr(spare, "fresh", fresh)
    asyncio.run(run.run("pc-1", "Start-Sleep 5", 30, show=True, lock="shared"))
    assert asked == [(True, "Start-Sleep 5")]
