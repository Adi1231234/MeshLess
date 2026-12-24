"""PCs one at a time, for the tools that change them (`tools/`): which ones, and the walk itself."""

import argparse
from collections.abc import AsyncIterator, Awaitable, Callable, Sequence
from contextlib import asynccontextmanager

from pc_lock import Target, hold

from . import hub
from .following import followed
from .pcs import SYSTEM, targets_of


def add_devices(parser: argparse.ArgumentParser) -> None:
    """The PCs by id, or `--all`: one of the two, so that naming none by mistake does not mean all."""
    which = parser.add_mutually_exclusive_group(required=True)
    which.add_argument("devices", nargs="*", default=[], help="device ids, as list_devices gives them")
    which.add_argument("--all", action="store_true", help="every PC on the hub's list")


type Targets = Callable[[list[str]], Awaitable[Sequence[Target]]]


async def in_turn(args: argparse.Namespace, why: str, one: Callable[[str, str], Awaitable[bool]],
                  targets: Targets = targets_of) -> int:
    """`one` on each PC of `args` that is online, one at a time, up to the first where it answers
    False or raises; with `args.dry_run`, where it changes nothing, on all of them. It gets the PC and
    the `lock` for its calls there: a hold, `why` said to those who wait, as nobody else may use the
    PC meanwhile. Ends by naming the PCs not done and those offline. Returns the exit code: 0 when
    there are none."""
    # An uninstalled PC has no MeshLess, and the hub refuses its key: nothing can be done there.
    online = {d["id"]: d["online"] for d in await hub.devices() if d["state"] != "uninstalled"}
    ids = list(online) if args.all else list(dict.fromkeys(args.devices))
    if unknown := [d for d in ids if d not in online]:
        raise SystemExit(f"not on the hub's list, or uninstalled: {', '.join(unknown)}")
    offline = [d for d in ids if not online[d]]
    left = [d for d in ids if online[d]]

    async def _done(device: str) -> bool:
        try:
            async with _lock(device) as lock:
                return await one(device, lock)
        except OSError as error:
            print(f"{device}: {error}", flush=True)
            return False

    @asynccontextmanager
    async def _lock(device: str) -> AsyncIterator[str]:
        if args.dry_run:
            yield "shared"
        else:
            async with hold(SYSTEM, await targets([device]), why) as held:
                yield held

    async def _walk() -> None:
        for device in list(left):
            if await _done(device):
                left.remove(device)
            elif not args.dry_run:
                break

    try:
        await followed(_walk())
    finally:
        for state, devices in {"not done": left, "offline, not done": offline}.items():
            if devices:
                print(f"{state}: {', '.join(devices)}", flush=True)
    return 1 if left or offline else 0
