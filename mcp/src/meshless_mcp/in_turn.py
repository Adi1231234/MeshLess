"""PCs one at a time, for the tools that change them (`tools/`): which ones, and the walk itself."""

import argparse
from collections.abc import Awaitable, Callable

from . import hub
from .link import close_all


def add_devices(parser: argparse.ArgumentParser) -> None:
    """The PCs by id, or `--all`: one of the two, so that naming none by mistake does not mean all."""
    which = parser.add_mutually_exclusive_group(required=True)
    which.add_argument("devices", nargs="*", default=[], help="device ids, as list_devices gives them")
    which.add_argument("--all", action="store_true", help="every PC on the hub's list")


async def in_turn(args: argparse.Namespace, one: Callable[[str], Awaitable[bool]]) -> int:
    """`one` on each PC of `args` that is online, one at a time, up to the first where it answers
    False or raises; with `args.dry_run`, where it changes nothing, on all of them. Ends by naming
    the PCs not done and those offline. Returns the exit code: 0 when there are none."""
    # An uninstalled PC has no MeshLess, and the hub refuses its key: nothing can be done there.
    online = {d["id"]: d["online"] for d in await hub.devices() if d["state"] != "uninstalled"}
    ids = list(online) if args.all else list(dict.fromkeys(args.devices))
    if unknown := [d for d in ids if d not in online]:
        raise SystemExit(f"not on the hub's list, or uninstalled: {', '.join(unknown)}")
    offline = [d for d in ids if not online[d]]
    left = [d for d in ids if online[d]]
    try:
        for device in list(left):
            if await one(device):
                left.remove(device)
            elif not args.dry_run:
                break
    finally:
        for why, devices in {"not done": left, "offline, not done": offline}.items():
            if devices:
                print(f"{why}: {', '.join(devices)}", flush=True)
        await close_all()
    return 1 if left or offline else 0
