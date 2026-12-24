"""What a command's caller hears when no path to the PC was found. The forward is a fake program."""

import asyncio
import sys
from pathlib import Path

from meshless_mcp import command, forward, link
from meshless_mcp.config import Config
from meshless_mcp.kept import PerDevice

WHY = ("no direct path to the device was found in time (hub 11.4 s, answer never, candidates sent 6 (4 host, "
       "2 srflx), failed to send 1 (1 relay), last error: i/o timeout, received 0, ICE new)")


def test_the_caller_gets_every_fact_the_forward_ended_with(monkeypatch):
    script = f"import sys; print('pc-1: connecting', file=sys.stderr); sys.exit({WHY!r})"
    spawn = asyncio.create_subprocess_exec

    async def start(*_command, **kwargs):
        return await spawn(sys.executable, "-c", script, **kwargs)
    monkeypatch.setattr(forward.asyncio, "create_subprocess_exec", start)
    monkeypatch.setattr(forward, "config", lambda: Config("https://hub.example", "token", Path("key"), "pipe"))
    monkeypatch.setattr(link, "_links", PerDevice(link.Link))
    reply = asyncio.run(command.ask("pc-1", "hostname", 5))
    assert reply == {"complete": False, "result": f"could not reach pc-1: {WHY}", "exit_code": None}
