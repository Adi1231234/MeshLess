import pytest


@pytest.fixture(autouse=True)
def own_file(tmp_path, monkeypatch):
    """A line of its own for each test, and no chat around it."""
    monkeypatch.setenv("PC_LOCK_FILE", str(tmp_path / "lock.db"))
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(tmp_path / "claude"))
    monkeypatch.delenv("CLAUDE_PID", raising=False)


@pytest.fixture
def anyio_backend():
    return "asyncio"
