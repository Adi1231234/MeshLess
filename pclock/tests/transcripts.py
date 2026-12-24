"""Files as Claude Code writes them, for a chat whose process the test chooses."""

import json
import os
from itertools import count
from pathlib import Path

from pc_lock import Caller

_ids = count(1)


class Agent:
    def __init__(self, transcript: Path) -> None:
        self.transcript = transcript
        transcript.parent.mkdir(parents=True, exist_ok=True)
        transcript.touch()

    def subagent(self, name: str) -> "Agent":
        return Agent(self.transcript.with_suffix("") / "subagents" / f"agent-{name}.jsonl")

    def write(self, text: str) -> None:
        with self.transcript.open("a", encoding="utf-8", newline="\n") as file:
            file.write(text)

    def says(self, content: list[dict], stop_reason: str | None) -> None:
        self.write(line("assistant", content, stop_reason=stop_reason))

    def calls(self) -> Caller:
        """A tool call, as the server hears of it."""
        tool = f"toolu_{next(_ids)}"
        self.says([{"type": "tool_use", "id": tool, "name": "run_command", "input": {}}], "tool_use")
        return Caller(tool_use_id=tool)

    def ends_its_turn(self) -> None:
        self.says([{"type": "text", "text": "Done."}], "end_turn")

    def is_stopped(self) -> None:
        self.write(line("user", [{"type": "text", "text": "[Request interrupted by user for tool use]"}]))


def line(kind: str, content: list[dict] | str, **more: object) -> str:
    return json.dumps({"type": kind, "message": {"role": kind, "content": content, **more}}) + "\n"


def chat(pid: int | None = None) -> Agent:
    """The main agent of a chat. Without a pid, the test's own process is the chat."""
    config = Path(os.environ["CLAUDE_CONFIG_DIR"])
    sessions = config / "sessions"
    sessions.mkdir(parents=True, exist_ok=True)
    pid = pid or os.getpid()
    (sessions / f"{pid}.json").write_text(json.dumps({"pid": pid, "sessionId": f"session-{pid}"}), encoding="utf-8")
    return Agent(config / "projects" / "some-project" / f"session-{pid}.jsonl")
