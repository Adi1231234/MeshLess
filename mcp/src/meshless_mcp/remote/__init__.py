"""The PowerShell that runs a command on a PC.

The SSH server inside MeshLess-pipe starts a command through cmd.exe, whose line holds 8191
characters, so only the short launch line (the reader) goes there. The reader takes two lines
from stdin, each any length: the runner (invoke.ps1, ready.ps1, as_user.ps1 when it runs as the
person at the screen, runner.ps1), sent as the PowerShell starts, then the command (`command_line`).
"""

import base64
import pathlib

_HERE = pathlib.Path(__file__).parent


def b64(text: str) -> str:
    """`text` as base64 of its UTF-8: it travels inside a script with no quoting to break."""
    return base64.b64encode(text.encode("utf-8")).decode("ascii")


def _script(*names: str) -> str:
    return "\n".join((_HERE / name).read_text(encoding="utf-8") for name in names)


# Defines MeshLess.Native, the few Windows calls the runner makes, then reads the first stdin line
# as the script and runs it in this scope, which keeps $meshlessIn.
# - The calls are emitted into a dynamic assembly: Add-Type would run the C# compiler, ~100 ms and
#   9 MB each time. PreserveSig: without it a return value is read as an HRESULT.
# - Stdin is read through a FileStream on its handle, not [Console]::In: under Windows' own sshd a
#   [Console]::In read started before data arrived never returned (measured 2026-12-16).
# It is quoted with double quotes on the launch line, so it holds none (tests/test_remote.py).
_READER = ("$t = [AppDomain]::CurrentDomain.DefineDynamicAssembly("
           "(New-Object Reflection.AssemblyName 'MeshLess.Native'), 'Run')"
           ".DefineDynamicModule('MeshLess.Native').DefineType('MeshLess.Native', 'Public, Class'); "
           "foreach ($f in ('GetStdHandle', [IntPtr], [int]), ('SetStdHandle', [bool], [int], [IntPtr]), "
           "('WTSGetActiveConsoleSessionId', [int])) { "
           "$t.DefinePInvokeMethod($f[0], 'kernel32.dll', 'Public, Static, PinvokeImpl', 'Standard', "
           "$f[1], [Type[]]@($f[2..3]), 'Winapi', 'Unicode').SetImplementationFlags('PreserveSig') }; "
           "$h = New-Object Microsoft.Win32.SafeHandles.SafeFileHandle ($t.CreateType()::GetStdHandle(-10)), $false; "
           "$meshlessIn = New-Object IO.StreamReader (New-Object IO.FileStream $h, 'Read'); "
           ". ([ScriptBlock]::Create([Text.Encoding]::UTF8.GetString("
           "[Convert]::FromBase64String($meshlessIn.ReadLine()))))")
LAUNCH = f'powershell.exe -NoProfile -NonInteractive -Command "{_READER}"'
_RUNNER = b64(_script("invoke.ps1", "ready.ps1", "runner.ps1"))
_RUNNER_AS_USER = b64(_script("invoke.ps1", "ready.ps1", "as_user.ps1", "runner.ps1"))


def runner_line(as_user: bool = False) -> str:
    """The reader's first line: the runner, which gets ready and then waits for the command."""
    return f"{_RUNNER_AS_USER if as_user else _RUNNER}\n"


def command_line(command: str) -> str:
    """The runner's line: the command to run."""
    return f"{b64(command)}\n"
