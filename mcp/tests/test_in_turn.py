"""A change to PCs one at a time: which PCs, where it stops, and that none is left out unsaid."""

import argparse
import asyncio
from contextlib import asynccontextmanager

import pytest

from meshless_mcp import in_turn


def pc(name: str, online: bool = True, state: str | None = None, answers: bool = True) -> dict:
    return {"id": name, "online": online, "state": state, "answers": answers}


def walked(monkeypatch, argv: list[str], listed: list[dict], fails: tuple = (),
           held: list | None = None) -> tuple[int, list[str]]:
    """The exit code and the PCs gone to, when the hub lists `listed` and the change fails on `fails`.
    `held` gets what was held, used and let go of, in order."""
    gone_to = []
    held = [] if held is None else held

    async def devices():
        return listed

    async def targets(devices):
        if gone := [d["id"] for d in listed if d["id"] in devices and not d["answers"]]:
            raise ConnectionError(f"could not reach {gone[0]}")
        return devices

    @asynccontextmanager
    async def hold(_system, devices, why):
        held.append(("held", *devices, why))
        yield "h1"
        held.append(("let go", *devices))

    async def one(device, lock):
        gone_to.append(device)
        held.append(("used", device, lock))
        return device not in fails

    monkeypatch.setattr(in_turn.hub, "devices", devices)
    monkeypatch.setattr(in_turn, "hold", hold)
    monkeypatch.setattr(in_turn, "followed", lambda walk: walk)
    parser = argparse.ArgumentParser()
    in_turn.add_devices(parser)
    parser.add_argument("--dry-run", action="store_true")
    return asyncio.run(in_turn.in_turn(parser.parse_args(argv), "a test", one, targets)), gone_to


def test_all_is_every_pc_on_the_hub_and_names_the_offline_ones(monkeypatch, capsys):
    listed = [pc("pc-1"), pc("pc-2", online=False), pc("pc-3"), pc("pc-4", False, "removing"),
              pc("pc-5", False, "uninstalled")]
    assert walked(monkeypatch, ["--all"], listed) == (1, ["pc-1", "pc-3"])
    assert capsys.readouterr().out == "offline, not done: pc-2, pc-4\n"


def test_it_stops_at_the_first_failure_and_names_what_is_left(monkeypatch, capsys):
    listed = [pc("pc-1"), pc("pc-2"), pc("pc-3")]
    assert walked(monkeypatch, ["--all"], listed, fails=("pc-2",)) == (1, ["pc-1", "pc-2"])
    assert capsys.readouterr().out == "not done: pc-2, pc-3\n"


def test_a_dry_run_goes_on_past_a_failure(monkeypatch):
    listed = [pc("pc-1"), pc("pc-2")]
    assert walked(monkeypatch, ["--all", "--dry-run"], listed, fails=("pc-1",)) == (1, ["pc-1", "pc-2"])


def test_each_pc_is_held_while_it_is_changed_and_no_longer(monkeypatch):
    held = []
    walked(monkeypatch, ["--all"], [pc("pc-1"), pc("pc-2")], held=held)
    assert held == [("held", "pc-1", "a test"), ("used", "pc-1", "h1"), ("let go", "pc-1"),
                    ("held", "pc-2", "a test"), ("used", "pc-2", "h1"), ("let go", "pc-2")]


def test_a_dry_run_keeps_nobody_out(monkeypatch):
    held = []
    walked(monkeypatch, ["--all", "--dry-run"], [pc("pc-1")], held=held)
    assert held == [("used", "pc-1", "shared")]


def test_a_pc_that_cannot_be_reached_is_not_done_and_ends_the_walk(monkeypatch, capsys):
    listed = [pc("pc-1", answers=False), pc("pc-2")]
    assert walked(monkeypatch, ["--all"], listed) == (1, [])
    assert capsys.readouterr().out == "pc-1: could not reach pc-1\nnot done: pc-1, pc-2\n"


def test_the_pcs_named_are_gone_to_once_each_and_no_other(monkeypatch, capsys):
    listed = [pc("pc-1"), pc("pc-2"), pc("pc-3")]
    assert walked(monkeypatch, ["pc-3", "pc-1", "pc-3"], listed) == (0, ["pc-3", "pc-1"])
    assert capsys.readouterr().out == ""


def test_an_id_the_hub_does_not_list_ends_before_any_pc(monkeypatch):
    with pytest.raises(SystemExit, match="not on the hub's list, or uninstalled: pc-9"):
        walked(monkeypatch, ["pc-1", "pc-9"], [pc("pc-1")])


@pytest.mark.parametrize("argv", [[], ["--all", "pc-1"]])
def test_either_all_or_ids_must_be_given(monkeypatch, argv):
    with pytest.raises(SystemExit) as ended:
        walked(monkeypatch, argv, [pc("pc-1")])
    assert ended.value.code == 2  # argparse's own usage error
