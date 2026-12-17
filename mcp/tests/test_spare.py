import asyncio

import pytest

from meshless_mcp import spare
from meshless_mcp.held import Held


class FakeProcess:
    def __init__(self, number: int):
        self.number = number
        self.closed = False

    def is_closing(self) -> bool:
        return self.closed

    def close(self) -> None:
        self.closed = True


@pytest.fixture
def started(monkeypatch: pytest.MonkeyPatch) -> list[FakeProcess]:
    """Every PowerShell the tests start, in order; one for a device named "down" cannot start."""
    procs: list[FakeProcess] = []

    async def fresh(device: str, _as_user: bool) -> FakeProcess:
        if device == "down":
            raise OSError("unreachable")
        procs.append(FakeProcess(len(procs)))
        return procs[-1]
    monkeypatch.setattr(spare, "fresh", fresh)
    monkeypatch.setattr(spare, "_ahead", {})
    monkeypatch.setattr(spare, "_held", Held())
    return procs


def numbers(taken: list[tuple[FakeProcess, bool]]) -> list[tuple[int, bool]]:
    return [(proc.number, ahead) for proc, ahead in taken]


def test_the_first_call_starts_its_own_and_one_ahead_which_the_next_call_takes(started):
    async def calls():
        return [await spare.take("pc-1", False), await spare.take("pc-1", False)]
    taken = asyncio.run(calls())
    assert numbers(taken) == [(0, False), (1, True)]
    assert len(started) == 3


@pytest.mark.usefixtures("started")
def test_each_account_has_its_own():
    async def calls():
        await spare.take("pc-1", False)
        return await spare.take("pc-1", True)
    assert asyncio.run(calls())[1] is False


def test_one_that_ended_since_is_replaced(started):
    async def calls():
        await spare.take("pc-1", False)
        await asyncio.sleep(0)
        for proc in started:
            proc.close()
        return await spare.take("pc-1", False)
    proc, ahead = asyncio.run(calls())
    assert not ahead and not proc.closed


@pytest.mark.usefixtures("started")
def test_one_that_could_not_start_is_tried_again_and_tells_why():
    async def calls():
        with pytest.raises(OSError):
            await spare.take("down", False)
        await spare.take("down", False)
    with pytest.raises(OSError):
        asyncio.run(calls())


def test_one_left_unused_is_closed(started, monkeypatch):
    monkeypatch.setattr(spare, "IDLE_SECONDS", 0.01)

    async def calls():
        await spare.take("pc-1", False)
        await asyncio.sleep(0.05)
        await spare._held.all_ended()
    asyncio.run(calls())
    assert [proc.closed for proc in started] == [False, True]
    assert spare._ahead == {}


def test_closing_closes_every_one_started_ahead(started):
    async def calls():
        await spare.take("pc-1", False)
        await spare.take("pc-2", True)
        await asyncio.sleep(0)
        await spare.close_all()
    asyncio.run(calls())
    assert sum(proc.closed for proc in started) == 2 and spare._ahead == {}
