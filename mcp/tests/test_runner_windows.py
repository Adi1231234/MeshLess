"""The runner (remote/) run here through cmd.exe, as the SSH server inside MeshLess-pipe starts it,
fed as spare.py and run.py feed it. Windows only: it is Windows PowerShell 5.1."""

import ctypes
import os
import subprocess
import sys

import pytest

from meshless_mcp import remote

pytestmark = [pytest.mark.windows, pytest.mark.skipif(sys.platform != "win32", reason="Windows PowerShell 5.1")]


def ran(command: str | None, as_user: bool = False) -> tuple[int, str, str]:
    """Exit code, stdout and stderr of `command` (None: stdin closes with no command); a runner
    that hangs fails the test."""
    proc = subprocess.Popen("cmd.exe /c " + remote.LAUNCH, stdin=subprocess.PIPE,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    sent = remote.runner_line(as_user) + (remote.command_line(command) if command is not None else "")
    try:
        out, err = proc.communicate(sent.encode(), timeout=30)
    finally:
        proc.kill()
    return proc.returncode, out.decode(), err.decode()


def test_closed_with_no_command_it_ends_and_runs_nothing():
    assert ran(None) == (0, "", "")


def test_a_command_that_reads_stdin_gets_its_end():
    code, _, stderr = ran("cmd /c findstr x; 'after'")
    assert code == 1 and stderr == "MeshLess-exit 1\r\n"


def _at_the_screen() -> bool:
    session = ctypes.c_ulong()
    ctypes.windll.kernel32.ProcessIdToSessionId(os.getpid(), ctypes.byref(session))
    return session.value == ctypes.windll.kernel32.WTSGetActiveConsoleSessionId()


def test_as_the_person_at_the_screen_it_runs_only_while_its_session_is_at_the_screen():
    not_run = 0x4D4C0001  # tells the pipe so (notRun in pipe/internal/sshd/clock.go)
    expected = (0, "here\r\n", "MeshLess-exit 0\r\n") if _at_the_screen() else (not_run, "", "MeshLess-moved\r\n")
    assert ran("'here'", as_user=True) == expected


@pytest.mark.parametrize(("command", "code"), [
    ("exit 300", 300), ("exit -1", -1), ("cmd /c exit -1073741819", -1073741819),
    ("$global:LASTEXITCODE = 'not a number'", 1), ("function f { exit 7 }; f; 'no'", 7)])
def test_every_exit_code_ends_the_runner_and_is_told_whole(command, code):
    returncode, _, stderr = ran(command)
    assert returncode == code & 0xFFFFFFFF
    assert stderr == f"MeshLess-exit {code}\r\n"


def test_an_error_that_stops_one_statement_lets_the_next_run_as_in_a_script():
    code, out, _ = ran("nosuchcmd; [int]::Parse('x'); Get-Item -NoSuch; 'after'")
    assert out.endswith("after\r\n") and code == 0


@pytest.mark.parametrize("command", ["throw 'boom'; 'no'", "Get-Item C:\\nope -ErrorAction Stop; 'no'", "'a' +"])
def test_an_error_that_stops_the_command_is_written_out_with_code_1(command):
    code, out, _ = ran(command)
    assert code == 1 and out and "no\r\n" not in out


def test_what_goes_straight_to_stderr_joins_the_output_in_order():
    _, out, stderr = ran("[Console]::Error.WriteLine('one'); "
                            "Start-Process cmd.exe -ArgumentList '/c echo two 1>&2' -NoNewWindow -Wait; 'three'")
    assert [line.strip() for line in out.splitlines()][:1] == ["one"]
    assert "two" in out and out.endswith("three\r\n")
    assert stderr == "MeshLess-exit 0\r\n"


def test_warnings_and_verbose_lines_keep_their_prefix_as_powershell_shows_them():
    _, out, _ = ran("Write-Warning 'careful'; Write-Verbose 'detail' -Verbose; 'end'")
    assert out.splitlines() == ["WARNING: careful", "VERBOSE: detail", "end"]


def test_an_error_names_where_it_came_from_and_never_the_runner_or_the_whole_command():
    """As powershell.exe -File names the script and shows no line of it for a top-level error."""
    code, out, _ = ran("Write-Error 'top'\nfunction f { Write-Error 'inside' }\nf\n'end'")
    assert code == 0 and out.endswith("end\r\n")
    assert "meshless" not in out.lower() and "Write-Error 'top'" not in out
    assert out.startswith("command : top\r\n") and "f : inside\r\nAt line:3 char:1\r\n+ f\r\n" in out


def test_output_and_errors_keep_hebrew_and_their_order():
    _, out, _ = ran("'שלום'; Write-Error 'שגיאה'; Write-Warning 'אזהרה'; 'סוף'")
    lines = [line for line in out.splitlines() if line.strip()]
    assert lines[0] == "שלום" and "שגיאה" in lines[1]
    assert "WARNING: אזהרה" in lines and lines[-1] == "סוף"


def test_output_is_laid_out_160_wide():
    assert ran("$Host.UI.RawUI.BufferSize.Width")[1] == "160\r\n"
