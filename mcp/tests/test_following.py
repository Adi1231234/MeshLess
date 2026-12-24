"""A server or a script hears from its PCs as long as it goes on (following.py)."""

import asyncio

import pytest

from meshless_mcp import following


@pytest.mark.parametrize("error", [None, RuntimeError("the file of the line is broken")])
def test_the_runs_of_meshless_are_followed_and_all_is_closed_after_it(monkeypatch, error):
    ended = []

    async def followed(system, runs, work):
        assert system == "meshless" and isinstance(runs, following.Runs)
        value = await work
        ended.append("following")
        if error:
            raise error
        return value

    async def close_all():
        ended.append("closed")

    async def work():
        return "done"

    monkeypatch.setattr("pc_lock.followed", followed)
    monkeypatch.setattr(following, "close_all", close_all)
    if error:
        with pytest.raises(RuntimeError, match="is broken"):
            asyncio.run(following.followed(work()))
    else:
        assert asyncio.run(following.followed(work())) == "done"
    assert ended == ["following", "closed"]
