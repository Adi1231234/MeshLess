"""Which agent of a chat made a call, and when its turn ended, read from Claude Code's own files.

None of this is documented; everything that depends on it is in this file. Seen in Claude Code
2.1.332:
- `<config>/sessions/<pid>.json` names the session of a chat's process.
- `<config>/projects/<project>/<session>.jsonl` is the main agent's transcript, and
  `.../<session>/subagents/**/agent-<id>.jsonl` a subagent's. Lines are only added.
- The line with a tool call is written at about the time the call arrives.
- A turn ends with an answer whose stop_reason is one of `ENDS`. A person's or another agent's stop
  adds a user line that starts with `INTERRUPTED`.
When a file is missing or reads differently, `find` returns None, and the chat's process alone
counts (caller.py, follow.py).
"""

import asyncio
import json
import logging
import os
import time
from collections.abc import Iterator
from pathlib import Path

from . import win

ENDS = ("end_turn", "stop_sequence", "refusal")
INTERRUPTED = "[Request interrupted by user"
TAIL = 8 * 1024 * 1024  # a transcript reaches hundreds of MB; the call is at its end
WRITTEN_S = 2  # the line of a call may come a moment after the call
# A file is missing, or not what this file expects.
UNREADABLE = (win.Error, OSError, ValueError, LookupError, TypeError, AttributeError)


async def find(chat: int, tool_use_id: str) -> tuple[str, int] | None:
    """The transcript with this call, and where in it the call's line ends."""
    try:
        config = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
        session = json.loads((config / "sessions" / f"{chat}.json").read_text(encoding="utf-8"))["sessionId"]
        main = max((config / "projects").glob(f"*/{session}.jsonl"), key=_written)
        until = time.monotonic() + WRITTEN_S
        async with asyncio.timeout(WRITTEN_S):
            with win.changes(main.parent, deep=True) as changed:
                while (found := await asyncio.to_thread(_search, main, tool_use_id, until)) is None:
                    await changed()
                return found
    except UNREADABLE as error:
        logging.getLogger(__name__).warning("the agent of a call was not found: %r", error)
        return None


def _written(file: Path) -> float:
    return file.stat().st_mtime


def _search(main: Path, tool_use_id: str, until: float) -> tuple[str, int] | None:
    """`until`: a thread cannot be cancelled, so it looks at the clock itself."""
    files = [main, *main.with_suffix("").glob("subagents/**/*.jsonl")]
    for file in sorted(files, key=_written, reverse=True):
        if time.monotonic() > until:
            raise TimeoutError
        for entry, end in _lines(file, max(0, file.stat().st_size - TAIL), tool_use_id.encode()):
            if entry.get("type") == "assistant" and any(part.get("id") == tool_use_id for part in _parts(entry)):
                return str(file), end
    return None


def ends(transcript: str, since: int) -> tuple[list[tuple[bool, int]], int]:
    """Each end of a turn after `since`: whether the agent was stopped, and where that line ends.
    Then how far this read."""
    found = []
    for entry, end in _lines(Path(transcript), since):
        since = end
        if entry.get("type") == "assistant" and entry["message"].get("stop_reason") in ENDS:
            found.append((False, since))
        elif entry.get("type") == "user" and any(_text(part).startswith(INTERRUPTED) for part in _parts(entry)):
            found.append((True, since))
    return found, since


def _lines(file: Path, since: int, having: bytes = b"") -> Iterator[tuple[dict, int]]:
    """The whole lines after `since`, each with the place it ends at."""
    with file.open("rb") as lines:
        lines.seek(since)
        for line in lines:
            since += len(line)
            if line.endswith(b"\n") and having in line:
                try:
                    entry = json.loads(line)
                except ValueError:  # the tail begins inside a line
                    continue
                if isinstance(entry, dict):
                    yield entry, since


def _parts(entry: dict) -> list[dict]:
    content = entry["message"]["content"]
    return [{"type": "text", "text": content}] if isinstance(content, str) else content


def _text(part: dict) -> str:
    return part.get("text") or ""
