import asyncio

import pytest

from meshless_mcp import spare
from meshless_mcp.held import Held
from meshless_mcp.spare import Claim


class FakeProcess:
    def __init__(self, number: int, run: str):
        self.number, self.run = number, run
        self.closed = False

    def is_closing(self) -> bool:
        return self.closed

    def close(self) -> None:
        self.closed = True


@pytest.fixture
def started(monkeypatch: pytest.MonkeyPatch) -> list[FakeProcess]:
    """Every PowerShell the tests start, in order; one for a device named "down" cannot start."""
    procs: list[FakeProcess] = []

    async def fresh(device: str, _as_user: bool, run: str, _show: str | None = None,
                    _detach: bool = False) -> FakeProcess:
        if device == "down":
            raise OSError("unreachable")
        procs.append(FakeProcess(len(procs), run))
        return procs[-1]
    monkeypatch.setattr(spare, "fresh", fresh)
    monkeypatch.setattr(spare, "_ahead", {})
    monkeypatch.setattr(spare, "_held", Held())
    return procs


def numbers(taken: list[tuple[FakeProcess, bool]]) -> list[tuple[int, bool]]:
    return [(proc.number, ahead) for proc, ahead in taken]


def test_the_first_call_starts_its_own_and_one_ahead_which_the_next_call_takes(started):
    async def calls():
        return [await Claim("pc-1", False).open(), await Claim("pc-1", False).open()]
    taken = asyncio.run(calls())
    assert numbers(taken) == [(0, False), (1, True)]
    assert len(started) == 3


@pytest.mark.usefixtures("started")
def test_each_account_has_its_own():
    async def calls():
        await Claim("pc-1", False).open()
        return await Claim("pc-1", True).open()
    assert asyncio.run(calls())[1] is False


def test_one_that_ended_since_is_replaced(started):
    async def calls():
        await Claim("pc-1", False).open()
        await asyncio.sleep(0)
        for proc in started:
            proc.close()
        return await Claim("pc-1", False).open()
    proc, ahead = asyncio.run(calls())
    assert not ahead and not proc.closed


@pytest.mark.usefixtures("started")
def test_one_that_could_not_start_is_tried_again_and_tells_why():
    async def calls():
        with pytest.raises(OSError):
            await Claim("down", False).open()
        await Claim("down", False).open()
    with pytest.raises(OSError):
        asyncio.run(calls())


def test_one_left_unused_is_closed(started, monkeypatch):
    monkeypatch.setattr(spare, "IDLE_SECONDS", 0.01)

    async def calls():
        await Claim("pc-1", False).open()
        await asyncio.sleep(0.05)
        await spare._held.all_ended()
    asyncio.run(calls())
    assert [proc.closed for proc in started] == [False, True]
    assert spare._ahead == {}


def test_closing_closes_every_one_started_ahead(started):
    async def calls():
        await Claim("pc-1", False).open()
        await Claim("pc-2", True).open()
        await asyncio.sleep(0)
        await spare.close_all()
    asyncio.run(calls())
    assert sum(proc.closed for proc in started) == 2 and spare._ahead == {}


def test_the_run_of_a_call_is_known_before_its_powershell_starts(started):
    async def calls():
        claims = []
        for detach in False, False, True:  # its own, the one ahead, one that goes on by itself
            claims.append(Claim("pc-1", detach=detach))
            await claims[-1].open()
        return [claim.first for claim in claims]
    runs = asyncio.run(calls())
    assert len(set(runs)) == 3 and set(runs) <= {proc.run for proc in started}


@pytest.mark.usefixtures("started")
def test_calls_that_wait_at_once_do_not_share_the_one_ahead():
    async def calls():
        await Claim("pc-1").open()
        return Claim("pc-1").first, Claim("pc-1").first
    one, other = asyncio.run(calls())
    assert one != other


def test_the_one_in_its_place_has_a_run_the_line_knows_from_the_first(started):
    async def calls():
        await Claim("pc-1").open()
        await asyncio.sleep(0)
        started[-1].close()
        claim = Claim("pc-1")
        await claim.open()
        return claim
    claim = asyncio.run(calls())
    assert claim.run == spare.second(claim.first)
    assert claim.run in [proc.run for proc in started]


def test_a_call_given_up_while_it_waited_closes_the_one_it_took(started):
    async def calls():
        await Claim("pc-1").open()
        await asyncio.sleep(0)
        Claim("pc-1").end()
    asyncio.run(calls())
    assert [proc.closed for proc in started] == [False, True]
