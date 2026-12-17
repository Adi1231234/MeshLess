# Gets this PowerShell ready for one command, then waits for it: the next stdin line, base64 of its
# UTF-8. The MCP starts it ahead of the call that will use it (spare.py), so a call waits only for
# the command itself. Stdin closed with no command: the MCP had no use for it, and it ends.
$ProgressPreference = 'SilentlyContinue'
# Our output goes out as UTF-8, not through the console's code page, which turned Hebrew into ??.
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
# The console host lays the command's output out at its console's width: 160, not the 120 of the
# hidden console this PowerShell has, so a table keeps its columns.
$Host.UI.RawUI.BufferSize = New-Object Management.Automation.Host.Size 160, $Host.UI.RawUI.BufferSize.Height
# What the command, or a program it starts, writes straight to this process's stderr joins stdout,
# in order. The channel's stderr keeps only the runner's own failures and, last, the command's exit
# code: the SSH client keeps only 8 bits of the exit status, as on POSIX (run.py reads it there).
# Script scope: as_user.ps1 and runner.ps1, which run after this file, write to it.
$script:meshlessStatus = [Console]::Error
[Console]::SetError([Console]::Out)
[void][MeshLess.Native]::SetStdHandle(-12, [MeshLess.Native]::GetStdHandle(-11))
$meshlessLine = $meshlessIn.ReadLine()
if ($null -eq $meshlessLine) { exit }
