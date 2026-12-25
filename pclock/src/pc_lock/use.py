"""A call or a hold, from asking for its PCs to leaving them."""

import asyncio
import contextlib
from collections.abc import AsyncIterator, Sequence
from dataclasses import dataclass, field

from . import ending, line, texts
from .asking import AgentNeeded, Ask, Target, check
from .caller import Caller, Owner, chat_of, named
from .cancel import surely
from .texts import Refused
from .wait import turn

BACKGROUND = ("until_done", "with_me", "stays_on")


@dataclass
class _Asked:
    owner: Owner
    caller: Caller
    targets: Sequence[Target]
    rows: list[int] = field(default_factory=list)  # in the order of `targets`; what is still here at the end leaves
    begun: set[int] = field(default_factory=set)  # those whose turn it was as they joined

    async def its_turn(self, row: int, name: str) -> None:
        if row not in self.begun:
            await turn(row, name, self.caller.tell)


@contextlib.asynccontextmanager
async def _asked(  # noqa: PLR0913 - what an Ask has, and by whom
    system: str, targets: Sequence[Target], why: str, caller: Caller, *, kind: str, lock: str, agent_matters: bool
) -> AsyncIterator[_Asked]:
    """Joins the lines, and leaves what nobody took over."""
    if not targets:
        raise Refused(texts.NO_PC)
    owner = await asyncio.to_thread(chat_of, caller)
    if agent_matters:
        owner = await named(owner, caller)
    asked = _Asked(owner, caller, list({target.pc: target for target in targets}.values()))
    try:
        try:
            asked.begun = await surely(line.join, Ask(system, kind, lock, why, asked.owner), asked.targets, asked.rows)
        except AgentNeeded:
            asked.owner = await named(owner, caller)
            asked.begun = await surely(line.join, Ask(system, kind, lock, why, asked.owner), asked.targets, asked.rows)
        yield asked
    finally:
        if asked.rows:
            await surely(ending.leave, asked.rows)


class Turn:
    """A call's turn on one PC, and what it left there."""

    def __init__(self, asked: _Asked, target: Target, row: int, background: str | None) -> None:
        self._asked, self._target, self._row, self._background = asked, target, row, background
        self._left: list[str] | None = None  # None: the PC did not say that the command ended
        self._log: str | None = None
        self._note: dict[str, list[str] | str | None] = {"beside": [], "running": None}

    def over(self, left: Sequence[str] = ()) -> None:
        """The PC said that the command ended, and what it started that still runs."""
        self._left = list(left)

    def goes_on(self, log: str) -> None:
        """The PC started a background command that writes to `log`."""
        self._log = log

    def note(self) -> dict[str, list[str] | str | None]:
        """What the call's reply has to say, once the turn is over."""
        return self._note

    async def __aenter__(self) -> "Turn":
        await self._asked.its_turn(self._row, self._target.name)
        self._asked.rows.remove(self._row)  # from here on this turn sees to it
        return self

    async def __aexit__(self, kind: type[BaseException] | None, *_: object) -> None:
        if self._left == [] or self._target.ref is None or self._background == "stays_on":
            self._note["beside"] = await surely(ending.leave, [self._row])
            return
        try:
            if not (kind and issubclass(kind, asyncio.CancelledError)):  # a cancelled call has no time for it
                self._asked.owner = await named(self._asked.owner, self._asked.caller)
        finally:
            self._note["beside"] = await surely(
                line.goes_on, self._row, self._asked.owner, self._background, self._log, self._left or []
            )
        self._note["running"] = self._running(f"r{self._row}")

    def _running(self, run: str) -> str:
        if self._left:
            return texts.left(run, self._left, self._background)
        return texts.background(run, self._log) if self._log else texts.unsure(run, self._target.name)


@contextlib.asynccontextmanager
async def using(  # noqa: PLR0913 - a call has all of these
    system: str,
    targets: Sequence[Target],
    lock: str,
    why: str,
    *,
    background: str | None = None,
    caller: Caller | None = None,
) -> AsyncIterator[dict[str, Turn]]:
    """Joins the line of each PC. Gives the call's turn on each, by the PC's key."""
    check(lock)
    if background and background not in BACKGROUND:
        raise Refused(texts.BACKGROUND)
    caller = caller or Caller()
    async with _asked(system, targets, why, caller, kind="call", lock=lock, agent_matters=bool(background)) as asked:
        turns = zip(asked.targets, tuple(asked.rows), strict=True)
        yield {target.pc: Turn(asked, target, row, background) for target, row in turns}


@contextlib.asynccontextmanager
async def _held(system: str, targets: Sequence[Target], why: str, caller: Caller) -> AsyncIterator[_Asked]:
    """All the PCs at once, given back at the end unless the block took over the rows."""
    async with _asked(system, targets, why, caller, kind="hold", lock="alone", agent_matters=True) as asked:
        await asked.its_turn(asked.rows[0], ", ".join(target.name for target in asked.targets))
        yield asked


async def take(system: str, targets: Sequence[Target], why: str, caller: Caller) -> tuple[str, bool]:
    """A hold that outlives this call. Returns its id, and whether the end of its agent's turn ends it."""
    async with _held(system, targets, why, caller) as asked:
        what = f"h{asked.rows[0]}"
        await surely(line.keep, asked.rows)
        asked.rows.clear()
        return what, asked.owner.agent is not None


@contextlib.asynccontextmanager
async def hold(system: str, targets: Sequence[Target], why: str) -> AsyncIterator[str]:
    """For a script: a hold that ends with the block, or with the script."""
    async with _held(system, targets, why, Caller()) as asked:
        what, owner = f"h{asked.rows[0]}", asked.owner
        asked.rows.clear()
    try:
        yield what
    finally:
        with contextlib.suppress(Refused):  # freed by hand
            await surely(ending.release, what, owner)
