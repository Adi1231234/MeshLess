"""A server or a script goes on as long as it hears from the PCs (following.py)."""

import asyncio

import pytest

from meshless_mcp import following


@pytest.fixture
def ended(monkeypatch):
    """What came to its end, in order."""
    ended = []

    async def close_all():
        ended.append("closed")

    monkeypatch.setattr(following, "close_all", close_all)
    return ended


def _follow(monkeypatch, ended, error: Exception | None = None) -> asyncio.Event:
    follows = asyncio.Event()

    async def follow(system, runs):
        assert system == "meshless" and isinstance(runs, following.Runs)
        follows.set()
        if error:
            raise error
        try:
            await asyncio.Event().wait()
        finally:
            ended.append("following")

    monkeypatch.setattr(following, "follow", follow)
    return follows


def test_the_following_ends_with_the_work(monkeypatch, ended):
    async def go():
        follows = _follow(monkeypatch, ended)
        return await following.followed(follows.wait())

    assert asyncio.run(asyncio.wait_for(go(), 5)) is True
    assert ended == ["following", "closed"]


def test_a_following_that_fails_ends_the_work(monkeypatch, ended):
    async def go():
        _follow(monkeypatch, ended, RuntimeError("the file of the line is broken"))
        await following.followed(asyncio.Event().wait())

    with pytest.raises(RuntimeError, match="the file of the line is broken"):
        asyncio.run(asyncio.wait_for(go(), 5))
    assert ended == ["closed"]
