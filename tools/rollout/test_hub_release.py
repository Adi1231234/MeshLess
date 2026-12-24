"""After a release, rollout says so and fails while the hub still hands new PCs another one."""

import httpx2
import pytest
from hub_release import behind, hub
from test_current import SHA, rolled_out

DONE = {"pc-1": {"sha256": SHA, "service": "Running"}}


def names(tag: str, sha256: str = SHA) -> str:
    return f"$AdminKey = @('k')\n$PipeVersion = '{tag}'\n$PipeSha256 = '{sha256}'\n$InstallFiles = 1\n"


def ran(monkeypatch, installer: str | Exception | None, *options: str) -> int:
    """The exit code of a rollout to a PC that has the release, with a hub that hands out `installer`."""
    async def handed_out():
        if isinstance(installer, Exception):
            raise installer
        return installer

    monkeypatch.setattr(hub, "installer", handed_out)
    return rolled_out(monkeypatch, [*options, "pc-1"], DONE, behind=behind)[0]


# None: the hub makes no installers. The last one leaves the PC to find the latest itself.
@pytest.mark.parametrize("script", [names("v1"), None, "$AdminKey = @('k')\n\n$InstallFiles = 1\n"])
def test_nothing_is_said_of_a_hub_whose_new_pcs_get_the_release(monkeypatch, capsys, script):
    assert ran(monkeypatch, script) == 0
    assert "new PCs" not in capsys.readouterr().out


@pytest.mark.parametrize("options", [[], ["--dry-run"]])
def test_a_hub_that_names_an_older_release_is_told_last_and_fails(monkeypatch, capsys, options):
    assert ran(monkeypatch, names("v0"), *options) == 1
    assert capsys.readouterr().out.endswith(
        "\nnew PCs still get v0, not the latest v1: deploy the hub (worker/README.md)\n")


def test_the_same_tag_with_another_program_is_not_the_release(monkeypatch):
    assert ran(monkeypatch, names("v1", "cd" * 32)) == 1


def test_a_release_asked_for_by_name_is_not_compared(monkeypatch):
    assert ran(monkeypatch, names("v2"), "--version", "v1") == 0


def test_a_hub_that_does_not_answer_fails_after_the_rollout(monkeypatch, capsys):
    assert ran(monkeypatch, httpx2.ConnectError("no route")) == 1
    assert capsys.readouterr().out.endswith("\nthe hub did not say which release new PCs get: no route\n")
