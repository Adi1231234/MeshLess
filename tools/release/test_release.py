"""Nothing is published unless every check passed: `gh` and the program are stand-ins here."""

import json
import pathlib
import sys

import pytest
import release

SIGNER = "owner/private/.github/workflows/sign.yml@main"
SHA = "a" * 64


@pytest.fixture
def github(monkeypatch):
    """GitHub with a draft of v1.2.3 whose program gets the digest `digest`; the calls made to it."""
    state = {"calls": [], "runs": [{"databaseId": 1}], "draft": True, "digest": SHA, "failing": None}

    def output(*command):
        line = " ".join(command)
        state["calls"].append(line)
        if state["failing"] and state["failing"] in line:
            raise SystemExit("failed")
        if "run list" in line:
            return json.dumps(state["runs"])
        if "isDraft" in line:
            return json.dumps({"isDraft": state["draft"]})
        if "dispatches" in line:
            return "77"
        if "--json assets" in line:
            return json.dumps({"assets": [{"name": release.ASSET, "digest": f"sha256:{state['digest']}"}]})
        return ""

    monkeypatch.setattr(release, "output", output)
    monkeypatch.setattr(release, "check", lambda _program, _tag: SHA)
    return state


def start(monkeypatch, *more):
    monkeypatch.setattr(sys, "argv", ["release.py", "v1.2.3", "--signer", SIGNER, *more])
    release.main()


def published(state) -> bool:
    return any("--draft=false" in call for call in state["calls"])


def test_signs_the_tag_and_publishes_last(github, monkeypatch):
    start(monkeypatch)
    [dispatch] = [c for c in github["calls"] if "dispatches" in c]
    assert "repos/owner/private/actions/workflows/sign.yml/" in dispatch
    assert "ref=main" in dispatch and "inputs[tag]=v1.2.3" in dispatch
    assert "--draft=false" in github["calls"][-1]


@pytest.mark.parametrize("wrong", [
    {"runs": []}, {"draft": False}, {"digest": "b" * 64},
    {"failing": "watch 1 "}, {"failing": "watch 77 "}, {"failing": "run download"}, {"failing": "release upload"},
])
def test_publishes_nothing_when_anything_is_wrong(github, monkeypatch, wrong):
    github.update(wrong)
    with pytest.raises(SystemExit):
        start(monkeypatch)
    assert not published(github)


def test_a_bad_signature_is_not_even_uploaded(github, monkeypatch):
    def refuse(_program, _tag):
        raise SystemExit("bad")
    monkeypatch.setattr(release, "check", refuse)
    with pytest.raises(SystemExit):
        start(monkeypatch)
    assert not any("release upload" in call for call in github["calls"])


def test_no_publish_leaves_the_draft_as_it_is(github, monkeypatch):
    start(monkeypatch, "--no-publish")
    assert not any("release upload" in call or "release edit" in call for call in github["calls"])


def test_asks_for_a_whole_signer(github, monkeypatch):
    monkeypatch.setattr(sys, "argv", ["release.py", "v1.2.3", "--signer", "owner/private"])
    with pytest.raises(SystemExit, match="signer must be"):
        release.main()
    assert not published(github)


@pytest.mark.windows
@pytest.mark.skipif(sys.platform != "win32", reason="Windows PowerShell 5.1")
def test_an_unsigned_program_is_refused_before_it_runs(monkeypatch, tmp_path):
    program = pathlib.Path(tmp_path, release.ASSET)
    program.write_bytes(b"MZ not signed")
    ran = []
    monkeypatch.setattr(release, "output", lambda *command: ran.append(command))
    with pytest.raises(SystemExit, match="signature"):
        release.check(program, "v1.2.3")
    assert not ran


def test_a_failed_command_stops_the_release():
    with pytest.raises(SystemExit, match="nothing was published"):
        release.output(sys.executable, "-c", "raise SystemExit(3)")
