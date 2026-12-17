"""The PowerShell that runs a command on a PC.

The SSH server inside MeshLess-pipe starts a command through cmd.exe, whose line holds 8191
characters, so only the short launch line (the reader) goes there. The reader takes two lines
from stdin: the runner (jobs.ps1, invoke.ps1, as_user.ps1 when it runs as the person at the
screen, runner.ps1), then the command, each any length.
"""

import base64
import pathlib

_HERE = pathlib.Path(__file__).parent


def b64(text: str) -> str:
    """`text` as base64 of its UTF-8: it travels inside a script with no quoting to break."""
    return base64.b64encode(text.encode("utf-8")).decode("ascii")


def _script(*names: str) -> str:
    return "\n".join((_HERE / name).read_text(encoding="utf-8") for name in names)


# Reads the first stdin line as the script and runs it in this scope, which keeps $meshlessIn. A
# FileStream on the stdin handle, not [Console]::In: under Windows' own sshd a [Console]::In read
# started before data arrived never returned (measured 2026-12-16); a FileStream reads under both.
# It is quoted with double quotes on the launch line, so it holds none (tests/test_remote.py).
_READER = ("$t = [AppDomain]::CurrentDomain.DefineDynamicAssembly("
           "(New-Object Reflection.AssemblyName 'MeshLessIn'), 'Run')"
           ".DefineDynamicModule('MeshLessIn').DefineType('MeshLessIn', 'Public, Class'); "
           "$t.DefinePInvokeMethod('GetStdHandle', 'kernel32.dll', 'Public, Static, PinvokeImpl', 'Standard', "
           "[IntPtr], [Type[]]@([int]), 'Winapi', 'Unicode').SetImplementationFlags('PreserveSig'); "
           "$h = New-Object Microsoft.Win32.SafeHandles.SafeFileHandle ($t.CreateType()::GetStdHandle(-10)), $false; "
           "$meshlessIn = New-Object IO.StreamReader (New-Object IO.FileStream $h, 'Read'); "
           ". ([ScriptBlock]::Create([Text.Encoding]::UTF8.GetString("
           "[Convert]::FromBase64String($meshlessIn.ReadLine()))))")
LAUNCH = f'powershell.exe -NoProfile -NonInteractive -Command "{_READER}"'
_RUNNER = b64(_script("jobs.ps1", "invoke.ps1", "runner.ps1"))
_RUNNER_AS_USER = b64(_script("jobs.ps1", "invoke.ps1", "as_user.ps1", "runner.ps1"))


def stdin_for(command: str, as_user: bool = False) -> str:
    """What the reader takes: the runner, then the command."""
    return f"{_RUNNER_AS_USER if as_user else _RUNNER}\n{b64(command)}\n"
