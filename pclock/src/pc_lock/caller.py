"""Who asks: the chat's process, and which of its agents."""

import os
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, replace

import psutil

from . import agent


async def _silent(_: str) -> None:
    pass


@dataclass(frozen=True)
class Caller:
    """What a server knows about a tool call. Without any of it, the asking process is a script."""

    tool_use_id: str | None = None
    port: int | None = None  # the client's end of the connection
    tell: Callable[[str], Awaitable[None]] = _silent  # keeps the chat from giving up on a long call


@dataclass(frozen=True)
class Owner:
    chat: int
    born: float
    agent: str | None = None  # its transcript
    seen: int = 0
    looked_up: bool = False


def _process(pid: int) -> tuple[int, float]:
    return pid, psutil.Process(pid).create_time()


ME = _process(os.getpid())


def chat_of(caller: Caller) -> Owner:
    """The chat at the other end of the connection, or the one this script runs in, or this process."""
    pid = _client(caller.port) if caller.port else os.environ.get("CLAUDE_PID")
    try:
        return Owner(*_process(int(pid))) if pid else Owner(*ME)
    except psutil.NoSuchProcess:
        return Owner(*ME)


def _client(port: int) -> int | None:
    for connection in psutil.net_connections("tcp"):
        if connection.laddr.port == port and connection.pid and connection.pid != os.getpid():
            return connection.pid
    return None


async def named(owner: Owner, caller: Caller) -> Owner:
    """The owner with its agent, if Claude Code's files tell."""
    if owner.looked_up:
        return owner
    found = await agent.find(owner.chat, caller.tool_use_id) if caller.tool_use_id else None
    path, seen = found or (None, 0)
    return replace(owner, agent=path, seen=seen, looked_up=True)
