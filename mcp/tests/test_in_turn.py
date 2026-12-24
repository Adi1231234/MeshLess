"""A change to PCs one at a time: which PCs, where it stops, and that none is left out unsaid."""

import argparse
import asyncio

import pytest

from meshless_mcp import in_turn


def pc(name: str, online: bool = True, state: str | None = None) -> dict:
    return {"id": name, "online": online, "state": state}


def walked(monkeypatch, argv: list[str], listed: list[dict], fails: tuple = ()) -> tuple[int, list[str]]:
    """The exit code and the PCs gone to, when the hub lists `listed` and the change fails on `fails`."""
    gone_to = []

    async def devices():
        return listed

    async def one(device):
        gone_to.append(device)
        return device not in fails

    monkeypatch.setattr(in_turn.hub, "devices", devices)
    parser = argparse.ArgumentParser()
    in_turn.add_devices(parser)
    parser.add_argument("--dry-run", action="store_true")
    return asyncio.run(in_turn.in_turn(parser.parse_args(argv), one)), gone_to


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
