"""The runner (remote/) run here through cmd.exe, as the SSH server inside MeshLess-pipe starts it,
with stdin held open as run.py holds it. Windows only: it is Windows PowerShell 5.1."""

import subprocess
import sys

import pytest

from meshless_mcp import remote

pytestmark = [pytest.mark.windows, pytest.mark.skipif(sys.platform != "win32", reason="Windows PowerShell 5.1")]


def ran(command: str) -> tuple[int, str, str]:
    """Exit code, stdout and stderr of `command`; a runner that hangs fails the test."""
    proc = subprocess.Popen("cmd.exe /c " + remote.LAUNCH, stdin=subprocess.PIPE,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    proc.stdin.write(remote.stdin_for(command).encode())
    proc.stdin.flush()  # and left open: closing it would stop the command
    try:
        proc.wait(timeout=30)
    finally:
        proc.kill()
        proc.stdin.close()
    return proc.returncode, proc.stdout.read().decode(), proc.stderr.read().decode()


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
