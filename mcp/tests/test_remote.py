import base64

from meshless_mcp import remote

CMD_LINE_LIMIT = 8191  # characters in one cmd.exe line


def _decoded(line: str) -> str:
    return base64.b64decode(line).decode("utf-8")


def test_launch_fits_one_cmd_line_and_quotes_the_reader_whole():
    assert len(remote.LAUNCH) < CMD_LINE_LIMIT
    assert remote.LAUNCH.count('"') == 2


def test_the_runner_is_one_line_that_runs_the_line_after_it():
    runner, rest = remote.runner_line().split("\n")
    assert "Invoke-MeshLessCommand" in _decoded(runner) and "$meshlessIn.ReadLine()" in _decoded(runner)
    assert rest == ""


def test_the_command_is_one_line_of_any_text():
    command = "'שלום' | Out-String\n# \"quotes\" and a comment"
    sent, rest = remote.command_line(command).split("\n")
    assert _decoded(sent) == command
    assert rest == ""


def test_b64_is_utf8():
    assert _decoded(remote.b64("כותרת")) == "כותרת"


def test_only_a_command_for_the_person_at_the_screen_checks_the_screen_is_still_its_session():
    def runner(as_user: bool) -> str:
        return _decoded(remote.runner_line(as_user))
    assert "WTSGetActiveConsoleSessionId" in runner(as_user=True)
    assert "WTSGetActiveConsoleSessionId" not in runner(as_user=False)
