"""Commands on PCs, each when it is its turn there (pc_lock): what the tools and the scripts use."""

import re
from typing import Any

from pc_lock import Caller, Turn

from . import background as in_background
from . import runs
from .command import Reply, failed, send
from .spare import Claim
from .turns import Note, each

# All that others see of a command is its first word: the rest may hold a secret.
_FIRST_WORD = re.compile(r"[\w:.\\/-]+")


class Turned(Reply):
    """What a command did on one PC, and how its turn there was."""

    beside: list[str]  # what others did on the PC meanwhile
    running: str | None  # what still runs there, and what to do about it


async def run(device: str, command: str, timeout: float, **how: Any) -> Turned:
    """`run_many` on one PC, with the same arguments: `lock` must be one of them."""
    return (await run_many([device], command, timeout, **how))[device]


async def run_many(  # noqa: PLR0913 - what a command can be told, and whose turn it is
    devices: list[str],
    command: str,
    timeout: float,
    as_user: bool = False,
    show: bool = False,
    *,
    lock: str,
    background: str | None = None,
    detach: bool = True,
    caller: Caller | None = None,
) -> dict[str, Turned]:
    """`command` run on every device at once, as SYSTEM or, with `as_user`, as the person signed in at
    its screen. `show` (as that person) also shows it in a window there until it ends. `timeout`
    counts from its turn. With `background` it goes on without this call (background.py), or with
    `detach=False` only what it leaves running does."""
    detach = detach and background is not None
    claims: dict[str, Claim] = {}

    def ref(device: str) -> str:
        claims[device] = Claim(device, as_user, command if show else None, detach)
        return f"{device} {claims[device].first}"

    async def one(device: str, turn: Turn) -> Reply:
        claim = claims[device]
        try:
            if detach:
                return await in_background.start(claim, command, turn)
            reply = await send(claim, command, timeout)
            if claim.sent and (left := await runs.left(claim, reply["complete"])) is not None:
                turn.over(left)
            return reply
        finally:
            if not claim.sent:  # nothing of it runs there, also when it was cancelled
                turn.over()

    first = _FIRST_WORD.search(command)
    why = f"{'run_command_as_user' if as_user or show else 'run_command'}: {first[0] if first else ''}"
    try:
        ended = await each(devices, lock, why, one, ref=ref, background=background, caller=caller)
    finally:
        for claim in claims.values():
            claim.end()
    return {device: _turned(what) for device, what in ended.items()}


def _turned(ended: tuple[Reply, Note] | Exception) -> Turned:
    if isinstance(ended, Exception):
        return {**failed(str(ended)), "beside": [], "running": None}
    reply, note = ended
    return {**reply, **note}
