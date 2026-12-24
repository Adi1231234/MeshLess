import pytest
from fake_line import FakeLine

from meshless_mcp import following, turns


@pytest.fixture(autouse=True)
def own_file(tmp_path, monkeypatch):
    """No test may touch the line this computer really uses (pc_lock), nor belong to a chat."""
    monkeypatch.setenv("PC_LOCK_FILE", str(tmp_path / "lock.db"))
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(tmp_path / "claude"))
    monkeypatch.delenv("CLAUDE_PID", raising=False)


@pytest.fixture
def line(monkeypatch) -> FakeLine:
    """Every PC is online, and it is each call's turn at once."""
    fake = FakeLine()
    monkeypatch.setattr(turns, "using", fake.using)
    monkeypatch.setattr(turns, "reachable", fake.reachable)
    monkeypatch.setattr(following, "follow", fake.follow)
    return fake
