import base64

from meshless_mcp import remote

CMD_LINE_LIMIT = 8191  # characters in one cmd.exe line


def _decoded(line: str) -> str:
    return base64.b64decode(line).decode("utf-8")


def test_launch_fits_one_cmd_line_and_quotes_the_reader_whole():
    assert len(remote.LAUNCH) < CMD_LINE_LIMIT
    assert remote.LAUNCH.count('"') == 2


def test_stdin_carries_the_runner_then_the_command_any_text():
    command = "'שלום' | Out-String\n# \"quotes\" and a comment"
    runner, sent, rest = remote.stdin_for(command).split("\n")
    assert "Enter-MeshLessJob" in _decoded(runner) and "Invoke-MeshLessCommand $meshlessSource" in _decoded(runner)
    assert _decoded(sent) == command
    assert rest == ""


def test_b64_is_utf8():
    assert _decoded(remote.b64("כותרת")) == "כותרת"


def test_only_a_command_for_the_person_at_the_screen_checks_it_is_not_system():
    def runner(as_user: bool) -> str:
        return _decoded(remote.stdin_for("1", as_user).split("\n")[0])
    assert "IsSystem" in runner(as_user=True)
    assert "IsSystem" not in runner(as_user=False)
