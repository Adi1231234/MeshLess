"""For the tests: PCs whose turn it always is, in the place of the line all servers share (pc_lock)."""

from collections.abc import AsyncIterator, Awaitable, Sequence
from contextlib import asynccontextmanager

from pc_lock import Caller, Target


class FakeTurn:
    """Keeps what it was told: `left` is None while nobody said that it is over."""

    def __init__(self, target: Target):
        self.target = target
        self.left: list[str] | None = None
        self.log: str | None = None

    async def __aenter__(self) -> "FakeTurn":
        return self

    async def __aexit__(self, *_: object) -> None:
        pass

    def over(self, left: Sequence[str] = ()) -> None:
        self.left = list(left)

    def goes_on(self, log: str) -> None:
        self.log = log

    def note(self) -> dict:
        return {"beside": [f"run_command on {self.target.name}"], "running": None}


class FakeLine:
    def __init__(self):
        self.away: dict[str, OSError] = {}  # PCs out of reach, and why
        self.asked: list[tuple[str, str, str | None]] = []  # lock, why and background of each call
        self.turns: dict[str, FakeTurn] = {}  # the last one of each PC

    async def reachable(self, devices: Sequence[str]) -> dict[str, Target | OSError]:
        return {device: self.away.get(device) or Target(f"machine-{device}", device) for device in devices}

    @asynccontextmanager
    async def using(self, _system: str, targets: Sequence[Target], lock: str, why: str, *,
                    background: str | None = None, caller: Caller | None = None) -> AsyncIterator[dict]:
        assert caller is None or isinstance(caller, Caller)
        self.asked.append((lock, why, background))
        turns = {target.pc: FakeTurn(target) for target in targets}
        self.turns |= {turn.target.name: turn for turn in turns.values()}
        yield turns

    async def followed[T](self, _system: str, _runs: object, work: Awaitable[T]) -> T:
        return await work
