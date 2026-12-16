"""The PowerShell that runs a command on a PC.

sshd starts a command through cmd.exe, whose line holds 8191 characters, so only the launch line
(boot.ps1) goes there. It starts the reader outside sshd's job, and the reader takes two lines
from stdin: the runner (jobs.ps1, invoke.ps1, runner.ps1), then the command, each any length.
"""

import base64
import pathlib

_HERE = pathlib.Path(__file__).parent


def _b64(text: str, encoding: str = "utf-8") -> str:
    return base64.b64encode(text.encode(encoding)).decode("ascii")


def _script(*names: str) -> str:
    return "\n".join((_HERE / name).read_text(encoding="utf-8") for name in names)


def _compact(script: str) -> str:
    """Without comment lines and indentation, so the launch line stays short."""
    lines = (line.strip() for line in script.splitlines())
    return "\n".join(line for line in lines if line and not line.startswith("#"))


def _encoded(script: str) -> str:
    return f"powershell.exe -NoProfile -NonInteractive -EncodedCommand {_b64(script, 'utf-16-le')}"


# Reads the first stdin line as the script and runs it in this scope, which keeps $meshIn. Not
# [Console]::In: under sshd a read it starts before data arrives never returns, not even at the
# end of input (measured 2026-12-16), while a FileStream on the same handle reads both.
_READER = ("$t = [AppDomain]::CurrentDomain.DefineDynamicAssembly((New-Object Reflection.AssemblyName 'MeshIn'), 'Run')"
           ".DefineDynamicModule('MeshIn').DefineType('MeshIn', 'Public, Class'); "
           "$t.DefinePInvokeMethod('GetStdHandle', 'kernel32.dll', 'Public, Static, PinvokeImpl', 'Standard', "
           "[IntPtr], [Type[]]@([int]), 'Winapi', 'Unicode').SetImplementationFlags('PreserveSig'); "
           "$h = New-Object Microsoft.Win32.SafeHandles.SafeFileHandle ($t.CreateType()::GetStdHandle(-10)), $false; "
           "$meshIn = New-Object IO.StreamReader (New-Object IO.FileStream $h, 'Read'); "
           ". ([ScriptBlock]::Create([Text.Encoding]::UTF8.GetString("
           "[Convert]::FromBase64String($meshIn.ReadLine()))))")
# Given to CreateProcessW as it is, with no cmd.exe on the way: plain text is 2.7 times shorter
# than encoded, which is what lets boot.ps1 and it fit in the launch line.
assert '"' not in _READER, "the reader is quoted with double quotes"
_CHILD = f'powershell.exe -NoProfile -NonInteractive -Command "{_READER}"'
LAUNCH = _encoded(_compact(_script("boot.ps1")).replace("__CHILD__", _CHILD.replace("'", "''")))
assert len(LAUNCH) < 8000, "the launch line must fit in one cmd.exe line"
_RUNNER = _b64(_script("jobs.ps1", "invoke.ps1", "runner.ps1"))


def stdin_for(command: str) -> str:
    """What the reader takes: the runner, then the command."""
    return f"{_RUNNER}\n{_b64(command)}\n"
