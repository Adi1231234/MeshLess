"""Puts this computer's SSH key in place of one that must go, one PC at a time (see README.md)."""

import argparse
import asyncio
import pathlib
import sys

import asyncssh
import httpx2
from machine import targets
from pc_keys import admin_keys
from public_key import blob, fingerprint, named, shown
from terminal import not_run, set_keys, typed

from meshless_mcp import hub
from meshless_mcp.closing import close_all
from meshless_mcp.config import config
from meshless_mcp.in_turn import add_devices, in_turn
from meshless_mcp.outcome import parsed
from meshless_mcp.run import run

HERE = pathlib.Path(__file__).parent
RESTART_SECONDS = 120
STATE = "\n".join(path.read_text(encoding="utf-8") for path in (
    HERE.parent.parent / "install" / "pipe.ps1", HERE / "state.ps1"))
GOES = "goes"


def own_key() -> str:
    """The public half of the key this computer signs in with, as a PC's config holds it."""
    line = asyncssh.read_private_key(str(config().key)).export_public_key().decode("ascii")
    return " ".join(line.split()[:2])  # without its comment


def plan(held: list[str], key: str, lost: str) -> list[tuple[str, str]]:
    """The lines a PC holds, and `key`, each with what happens to it."""
    fates = [(line, GOES if lost and fingerprint(line) == lost else "stays") for line in held]
    return fates if blob(key) in map(blob, held) else [*fates, (key, "is added")]


async def state(device: str, lock: str) -> dict | None:
    """What state.ps1 reports, over a sign-in made now; None, with why printed, when there is none."""
    await close_all()
    reply = await run(device, STATE, 60, lock=lock)
    if (reported := parsed(reply)) is None:
        print(f"{device}: this computer's key does not sign in: {reply['result'].strip()}", flush=True)
    return reported


async def restarted_with(device: str, line: str) -> None:
    """Types `line`, which starts set-keys.ps1, and waits until the service of `device` has
    connected to the hub anew."""
    since = {d["id"]: d["connectedAt"] for d in await hub.devices()}[device]
    await typed(device, line)
    if await hub.connected(device, since, RESTART_SECONDS) is None:
        raise ConnectionError(f"it did not connect to the hub again within {RESTART_SECONDS} s")


async def replaced(device: str, lock: str, key: str, lost: str, dry_run: bool) -> str:
    """Removes the key with the fingerprint `lost`, only after a sign-in with `key`; every other key
    stays. A dry run ends before the first change. Returns what is wrong, or nothing."""
    fates = plan(await admin_keys(device), key, lost)
    for line, fate in fates:
        print(f"{device}: {shown(line)}{' of this computer' if blob(line) == blob(key) else ''}: {fate}")
    gone = next((blob(line) for line, fate in fates if fate == GOES), "")
    if lost and not gone:
        print(f"{device}: the key to remove is not there")
    signs_in = await state(device, lock) is not None
    if dry_run:
        await typed(device, not_run(set_keys(key, gone)))
        first = "" if signs_in else "add this computer's key, sign in with it, and only then "
        print(f"{device}: would {first}{'remove the one that goes and ' if gone else ''}restart the service")
        return ""
    if not signs_in:
        await restarted_with(device, set_keys(key))
        if await state(device, lock) is None:
            return "the key was added, yet it does not sign in; nothing was removed"
    # Also when no key goes: the restart cuts what the lost key or an old token still has open.
    await restarted_with(device, set_keys(key, gone))
    after, held = await state(device, lock), await admin_keys(device)
    right = after == {"applied": True} and held == [line for line, fate in fates if fate != GOES]
    return "" if right else f"not as it should be: {after}, {held}"


async def one(device: str, lock: str, key: str, lost: str, dry_run: bool) -> bool:
    try:
        wrong = await replaced(device, lock, key, lost, dry_run)
    except (OSError, httpx2.HTTPError) as error:
        wrong = str(error) or repr(error)
    if wrong or not dry_run:
        print(f"{device}: {wrong or 'done'}", flush=True)
    return not wrong


async def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    add_devices(parser)
    parser.add_argument("--remove", type=named, metavar="KEY",
                        help="the key that goes: its SHA256:... fingerprint or its .pub file")
    parser.add_argument("--dry-run", action="store_true", help="only look, change nothing")
    args = parser.parse_args()
    if not (args.remove or args.dry_run):
        parser.error("name the key that goes with --remove; --dry-run lists the keys of each PC")
    key = own_key()
    if args.remove == fingerprint(key):
        parser.error(f"{args.remove} is this computer's own key ({config().key})")
    print(f"this computer's key: {fingerprint(key)}, {config().key}")
    return await in_turn(args, "replacing an SSH key",
                         lambda device, lock: one(device, lock, key, args.remove or "", args.dry_run), targets)


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
