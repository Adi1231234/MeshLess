"""python -m pc_lock, as a person or a background shell runs it."""

import asyncio
import subprocess
import sys

import pytest
from processes import PATIENCE_S, Call, joined, other, rows, said, until
from servers import leaves

from pc_lock import __main__, ending

pytestmark = pytest.mark.anyio


async def command(*args: str) -> subprocess.CompletedProcess:
    asked = [sys.executable, "-m", "pc_lock", *args]
    return await asyncio.to_thread(
        subprocess.run, asked, capture_output=True, encoding="utf-8", timeout=PATIENCE_S, check=False
    )


async def test_the_list_shows_who_has_each_pc_and_how_many_wait():
    assert (await command()).stdout == "No PC is in use.\n"
    with other("hold", "a") as process:
        await said(process)
        waits = Call("a", "shared")
        await joined(2)
        assert (await command()).stdout == "a: alone, 0 min, h1: a script's hold; 1 waiting\n"
        process.kill()
        await waits.begins()
        await waits.done()


async def test_free_stops_what_has_the_pc_and_the_next_one_gets_it():
    run = await leaves("a", name="the counter")
    waits = Call("a", "alone")
    await joined(2)
    freeing = asyncio.create_task(command("free", "The Counter"))
    await until(lambda: rows()[0]["policy"] == "stop")
    assert not waits.inside.is_set()
    ending.finish(rows()[0]["id"], 1, "")  # the PC's word, as a server gets it
    assert (await freeing).stdout == "The Counter is free.\n"
    await waits.begins()
    await waits.done()
    assert (await command("wait", run)).stdout == f"{run} ended because it was stopped, exit code 1.\n"


async def test_free_removes_a_run_its_pc_says_nothing_about(monkeypatch, capsys):
    run = await leaves("a")
    monkeypatch.setattr(__main__, "FREE_S", 0.1)
    await asyncio.to_thread(__main__.free, "a")
    assert f"{run} was removed, though its PC did not say that it ended." in capsys.readouterr().out
    assert rows() == []


async def test_free_wants_one_pc():
    await leaves("a", name="twin")
    await leaves("b", name="twin")
    for wanted, answer in [("twin", "2 PCs in use are called twin. Their keys: a b"), ("c", "0 PCs in use")]:
        refused = await command("free", wanted)
        assert refused.returncode == 1
        assert answer in refused.stderr
    assert len(rows()) == 2


async def test_wait_returns_when_a_run_ended():
    run = await leaves("a")
    waiting = asyncio.create_task(command("wait", run))
    await asyncio.sleep(1)
    assert not waiting.done()
    ending.finish(rows()[0]["id"], 3, "אבג")
    assert (await waiting).stdout == f"{run} ended by itself, exit code 3.\nאבג\n"
    assert "there is no r99" in (await command("wait", "r99")).stderr
