"""The parts of the shared server that need no HTTP: its port, its paths and its watch for new code."""

import os
import threading
import time

import pytest
from watchdog.events import EventsLostEvent

from meshless_mcp import server
from meshless_mcp.paths import absolute_here
from meshless_mcp.shared import serve
from meshless_mcp.shared.newcode import LOCK, PACKAGE, NewCode
from meshless_mcp.shared.port import VARIABLE, port


def tell(ran: list, name: str | None = None):
    async def served(*args):
        ran.append(name or args)
    return served


@pytest.mark.parametrize("value", [None, "", " "])
def test_without_a_port_it_serves_stdio(value, monkeypatch):
    monkeypatch.delenv(VARIABLE, raising=False)
    if value is not None:
        monkeypatch.setenv(VARIABLE, value)
    ran = []
    monkeypatch.setattr(server.mcp, "run_stdio_async", tell(ran, "stdio"))
    monkeypatch.setattr(server, "followed", lambda serving: serving)
    server.main()
    assert ran == ["stdio"]


def test_with_a_port_it_serves_http_on_it(monkeypatch):
    monkeypatch.setenv(VARIABLE, "47310")
    ran = []
    monkeypatch.setattr(serve, "serve", tell(ran))
    monkeypatch.setattr(server, "followed", lambda serving: serving)
    server.main()
    assert ran == [(server.mcp, 47310)]


@pytest.mark.parametrize("value", ["0", "65536", "-1", "stdio", "80.5"])
def test_a_port_that_is_none_is_an_error(value, monkeypatch):
    monkeypatch.setenv(VARIABLE, value)
    with pytest.raises(SystemExit, match="is not a port"):
        port()


def test_a_relative_local_path_is_refused_only_when_shared(monkeypatch, tmp_path):
    monkeypatch.delenv(VARIABLE, raising=False)
    assert absolute_here("notes.txt") == "notes.txt"
    monkeypatch.setenv(VARIABLE, "47310")
    assert absolute_here(str(tmp_path)) == str(tmp_path)
    with pytest.raises(ValueError, match="give the full path"):
        absolute_here("notes.txt")


@pytest.mark.parametrize(("name", "is_code"), [("a.py", True), ("remote/runner.ps1", True), ("a.pyc", False)])
def test_a_source_file_written_later_is_new_code(name, is_code, tmp_path):
    (tmp_path / "remote").mkdir()
    (tmp_path / "old.py").touch()
    os.utime(tmp_path / "old.py", (1, 1))
    found = threading.Event()
    with NewCode([tmp_path], since=time.time() - 1).watched(found.set):
        assert not found.is_set()
        (tmp_path / name).write_text("new")
        assert found.wait(5 if is_code else 0.5) == is_code


def test_the_code_of_the_lock_counts_too():
    assert NewCode()._folders == [PACKAGE, LOCK]
    assert LOCK.name == "pc_lock" and (LOCK / "__init__.py").exists()


def test_code_changed_before_the_watch_began_counts(tmp_path):
    (tmp_path / "a.py").touch()
    found = threading.Event()
    with NewCode([tmp_path], since=time.time() - 10).watched(found.set):
        assert found.is_set()


def test_code_changed_in_events_the_system_lost_counts(tmp_path):
    found = threading.Event()
    code = NewCode([tmp_path], since=0)
    with code.watched(found.set):
        pass
    (tmp_path / "a.py").touch()
    code.dispatch(EventsLostEvent(str(tmp_path)))
    assert found.is_set()
