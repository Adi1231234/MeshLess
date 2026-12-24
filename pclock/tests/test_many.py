"""Many calls of several processes at once. `PC_LOCK_ROUNDS` makes it longer."""

import asyncio
import os
from contextlib import ExitStack
from itertools import groupby

import pytest
from processes import other, rows, said

pytestmark = pytest.mark.anyio

ROUNDS = int(os.environ.get("PC_LOCK_ROUNDS", "15"))
PROCESSES, THREADS, PCS = 3, 4, 2


async def test_no_call_overlaps_or_overtakes_one_it_conflicts_with():
    """The clock is the computer's, the same in all processes. Each call notes a time after it began
    and one before it ended, so an order that is wrong here was wrong."""
    with ExitStack() as stack:
        processes = [stack.enter_context(other("many", str(ROUNDS), str(THREADS))) for _ in range(PROCESSES)]
        noted = await asyncio.gather(*(_noted(process) for process in processes))
    calls = sorted(call for one in noted for call in one)
    assert rows() == []
    together = 0
    for _, line in groupby(calls, key=lambda call: call[0]):
        last = last_alone = 0
        for _, _, alone, began, ended in line:  # in the order they joined
            assert began >= (last if alone else last_alone)
            together += began < last
            last = max(last, ended)
            last_alone = max(last_alone, ended) if alone else last_alone
    print(f"{len(calls)} calls, {together} of them beside another one")
    assert together


async def _noted(process) -> list[tuple[int, ...]]:
    return [tuple(map(int, (await said(process)).split())) for _ in range(ROUNDS * THREADS * PCS)]
