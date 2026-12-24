"""Makes this computer's SSH key the only one that PCs let in, one PC at a time (see README.md)."""

import argparse
import asyncio
import json
import pathlib
import sys

import asyncssh
import httpx2
from terminal import not_run, set_keys, typed

from meshless_mcp import hub
from meshless_mcp.config import config
from meshless_mcp.in_turn import add_devices, in_turn
from meshless_mcp.link import close_all
from meshless_mcp.outcome import parsed
from meshless_mcp.run import run

HERE = pathlib.Path(__file__).parent
RESTART_SECONDS = 120
STATE = "\n".join(path.read_text(encoding="utf-8") for path in (
    HERE.parent.parent / "install" / "pipe.ps1", HERE / "state.ps1"))


def public_key() -> str:
    """The public half of the key this computer signs in with, as a PC's config holds it."""
    line = asyncssh.read_private_key(str(config().key)).export_public_key().decode("ascii")
    return " ".join(line.split()[:2])  # without its comment


async def state(device: str) -> dict | None:
    """What state.ps1 reports, over a sign-in made now; None, with why printed, when there is none."""
    await close_all()
    reply = await run(device, STATE, 60)
    if (reported := parsed(reply)) is None:
        print(f"{device}: {reply['result'].strip()}", flush=True)
    return reported


async def restarted_with(device: str, key: str, only: bool) -> None:
    """Runs set-keys.ps1 on `device` and waits until its service has connected to the hub anew."""
    since = {d["id"]: d["connectedAt"] for d in await hub.devices()}[device]
    await typed(device, set_keys(key, only))
    if await hub.connected(device, since, RESTART_SECONDS) is None:
        raise ConnectionError(f"it did not connect to the hub again within {RESTART_SECONDS} s")


async def replaced(device: str, key: str) -> str:
    """Leaves `key` as the only one; the other keys go only after a sign-in with it. Returns what is
    wrong, or nothing."""
    if await state(device) is None:
        await restarted_with(device, key, only=False)
        if await state(device) is None:
            return "the key was added, yet it does not sign in; the keys that were there still do"
    # Also when it is the only key already: the restart cuts what an old key or token still has open.
    await restarted_with(device, key, only=True)
    after = await state(device)
    return "" if after == {"keys": [key], "applied": True} else f"not as it should be: {json.dumps(after)}"


async def looked_at(device: str, key: str) -> None:
    """The dry run: tries the sign-in and the terminal, and says what would be done."""
    before = await state(device)
    await typed(device, not_run(set_keys(key, only=True)))
    if before is None:
        print(f"{device}: would add the key, sign in with it, and remove all others")
    else:
        others = [k for k in before["keys"] if k.split()[:2] != key.split()]
        print(f"{device}: signs in; would restart the service and remove {json.dumps(others)}")


async def one(device: str, key: str, dry_run: bool) -> bool:
    try:
        wrong = await (looked_at if dry_run else replaced)(device, key)
    except (OSError, httpx2.HTTPError) as error:
        wrong = str(error) or repr(error)
    if wrong or not dry_run:
        print(f"{device}: {wrong or 'lets in only this key'}", flush=True)
    return not wrong


async def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    add_devices(parser)
    parser.add_argument("--dry-run", action="store_true", help="only look, change nothing")
    args = parser.parse_args()
    key = public_key()
    print(f"the key to keep: {key} ({config().key})")
    return await in_turn(args, lambda device: one(device, key, args.dry_run))


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
