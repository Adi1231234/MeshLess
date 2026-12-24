"""Whose call it is, and when a turn ended, from sample transcripts."""

import asyncio
import json
import os
from pathlib import Path

import pytest
import transcripts
from transcripts import line

from pc_lock import agent

pytestmark = pytest.mark.anyio


async def test_finds_the_agent_that_made_the_call():
    main = transcripts.chat()
    first, second = main.subagent("1"), main.subagent("2")
    for one in (main, first, second):
        call = one.calls()
        one.says([{"type": "text", "text": f"about {call.tool_use_id}"}], None)
        path, seen = await agent.find(os.getpid(), call.tool_use_id)
        assert path == str(one.transcript)
        text = one.transcript.read_bytes()
        assert text[:seen].endswith(b'"stop_reason": "tool_use"}}\n')
        assert call.tool_use_id.encode() in text[:seen].splitlines()[-1]


async def test_finds_a_call_whose_line_comes_after_it(monkeypatch):
    monkeypatch.setattr(agent, "WRITTEN_S", 60)
    main = transcripts.chat()
    main.says([], None)
    looking = asyncio.create_task(agent.find(os.getpid(), "toolu_late"))
    await asyncio.sleep(0.5)
    text = line("assistant", [{"type": "tool_use", "id": "toolu_late"}], stop_reason="tool_use")
    main.write(text[:40])  # written in two pieces
    await asyncio.sleep(0.5)
    main.write(text[40:])
    assert await looking == (str(main.transcript), main.transcript.stat().st_size)


async def test_finds_a_call_at_the_end_of_a_long_transcript(monkeypatch):
    monkeypatch.setattr(agent, "TAIL", 500)
    main = transcripts.chat()
    for _ in range(100):
        main.says([{"type": "text", "text": "earlier"}], None)
    call = main.calls()
    assert (await agent.find(os.getpid(), call.tool_use_id))[0] == str(main.transcript)


@pytest.mark.parametrize("content", [None, "not json", "[]", '{"session": "renamed"}'])
async def test_a_changed_session_file_gives_no_agent(content):
    call = transcripts.chat().calls()
    replace(session_file(), content)
    assert await agent.find(os.getpid(), call.tool_use_id) is None


@pytest.mark.parametrize(
    "content",
    [
        None,
        '{"type": "assistant", "id": "toolu_x"}\n',
        '{"type": "assistant", "message": "toolu_x"}\n',
        '["toolu_x"]\nnull\nnot json\n',
    ],
)
async def test_a_changed_transcript_gives_no_agent(content, monkeypatch):
    monkeypatch.setattr(agent, "WRITTEN_S", 0.3)
    replace(transcripts.chat().transcript, content)
    assert await agent.find(os.getpid(), "toolu_x") is None


def session_file() -> Path:
    return next(Path(os.environ["CLAUDE_CONFIG_DIR"], "sessions").iterdir())


def replace(file: Path, content: str | None) -> None:
    file.unlink()
    if content is not None:
        file.write_text(content, encoding="utf-8")


def test_ends_of_turns():
    main = transcripts.chat()
    main.write(line("user", "please do it"))
    main.calls()
    main.write(line("user", [{"type": "tool_result", "content": "[Request interrupted by user"}]))
    main.write(json.dumps({"type": "system", "subtype": "anything"}) + "\n")
    assert agent.ends(str(main.transcript), 0) == ([], size(main))
    main.ends_its_turn()
    after_end = size(main)
    main.write(line("user", "[Request interrupted by user]"))  # content may be a plain text
    after_stop = size(main)
    text = line("assistant", [], stop_reason="end_turn")
    main.write(text[:30])  # half a line
    assert agent.ends(str(main.transcript), 0) == ([(False, after_end), (True, after_stop)], after_stop)
    assert agent.ends(str(main.transcript), after_end) == ([(True, after_stop)], after_stop)
    main.write(text[30:])
    assert agent.ends(str(main.transcript), after_stop) == ([(False, size(main))], size(main))


def test_an_answer_in_several_lines_ends_once():
    """Claude Code writes each part of an answer as a line of its own; only the last has the reason."""
    main = transcripts.chat()
    main.says([{"type": "thinking", "thinking": "so"}], None)
    main.says([{"type": "text", "text": "One moment."}], None)
    main.ends_its_turn()
    assert agent.ends(str(main.transcript), 0) == ([(False, size(main))], size(main))


def size(one: transcripts.Agent) -> int:
    return one.transcript.stat().st_size
