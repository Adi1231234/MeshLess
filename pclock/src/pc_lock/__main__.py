"""For a person or a background shell: who has the PCs, free one by hand, wait for a run or hold."""

import argparse
import asyncio
import sys

from . import ending, look, texts
from .caller import Caller
from .texts import Refused
from .wait import until_over

FREE_S = 20  # how long the PC has to say that what ran there is over


def show() -> None:
    lines = look.lines()
    print("\n".join(f"{name}: {texts.use(rows)}" for (_, name), rows in lines.items()) or "No PC is in use.")


def free(wanted: str) -> None:
    keys = [pc for pc, name in look.lines() if wanted.lower() in (pc.lower(), name.lower())]
    if len(keys) != 1:
        raise Refused(f"{len(keys)} PCs in use are called {wanted}. {' '.join(['Their keys:', *keys]) if keys else ''}")
    runs = ending.take_away(keys[0])
    for run in asyncio.run(_not_over(runs)):
        ending.forget(run)
        print(f"{run} was removed, though its PC did not say that it ended.")
    print(f"{wanted} is free.")


async def _not_over(runs: list[str]) -> list[str]:
    waiting = [asyncio.create_task(until_over(run, Caller().tell), name=run) for run in runs]
    late = (await asyncio.wait(waiting, timeout=FREE_S))[1] if waiting else set()
    return sorted(task.get_name() for task in late)


def wait(what: str) -> None:
    ended = asyncio.run(until_over(what, Caller().tell))
    code = "" if ended["code"] is None else f", exit code {ended['code']}"
    print(f"{what} ended {ended['how']}{code}.\n{ended['log']}".rstrip())


def main() -> None:
    parser = argparse.ArgumentParser(prog="pc_lock", description="Whose turn it is on each PC.")
    parser.set_defaults(run=lambda _: show())
    commands = parser.add_subparsers()
    one = commands.add_parser("free", help="stop and remove what has this PC")
    one.add_argument("pc", help="its name or its key")
    one.set_defaults(run=lambda given: free(given.pc))
    one = commands.add_parser("wait", help="return when this run or hold ended")
    one.add_argument("id")
    one.set_defaults(run=lambda given: wait(given.id))
    given = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")  # a log has any text
    try:
        given.run(given)
    except Refused as refused:
        sys.exit(str(refused).strip())


if __name__ == "__main__":
    main()
