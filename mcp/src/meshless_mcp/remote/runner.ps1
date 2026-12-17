# Runs one command for run_command (run.py), after jobs.ps1 and invoke.ps1. The MCP keeps stdin
# open while it waits; the line after this script is the command, base64 of its UTF-8.
$ProgressPreference = 'SilentlyContinue'
# Our output goes out as UTF-8, not through the console's code page, which turned Hebrew into ??.
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
# The console host lays the command's output out at its console's width: 160, not the 120 of the
# hidden console this PowerShell has, so a table keeps its columns.
$Host.UI.RawUI.BufferSize = New-Object Management.Automation.Host.Size 160, $Host.UI.RawUI.BufferSize.Height
# What the command, or a program it starts, writes straight to this process's stderr joins stdout,
# in order. The channel's stderr keeps only the runner's own failures and, last, the command's exit
# code: the SSH client keeps only 8 bits of the exit status, as on POSIX (run.py reads it there).
$meshlessStatus = [Console]::Error
[Console]::SetError([Console]::Out)
[void][MeshLess.Native]::SetStdHandle(-12, [MeshLess.Native]::GetStdHandle(-11))
$meshlessJob = Enter-MeshLessJob
$meshlessSource = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($meshlessIn.ReadLine()))
# The SSH server does not stop a command whose channel closes: it only closes its stdin.
# So when stdin closes first (the MCP's timeout, a cut connection, the MCP gone) the whole job is
# ended here: the command, everything it started, and this PowerShell.
$meshlessWatch = [powershell]::Create()
[void]$meshlessWatch.AddScript({ param($in, $job) while ($in.Read() -ge 0) {}; [void][MeshLess.Native]::TerminateJobObject($job, 1) }).AddArgument($meshlessIn).AddArgument($meshlessJob)
[void]$meshlessWatch.BeginInvoke()
$meshlessCode = Invoke-MeshLessCommand $meshlessSource
# The command ended: what it left running on purpose (Start-Process) keeps running.
if ((Get-MeshLessJobCount $meshlessJob) -gt 1) { Set-MeshLessJobKill $meshlessJob $false }
[Console]::Out.Flush()
$meshlessStatus.WriteLine("MeshLess-exit $meshlessCode")
$meshlessStatus.Flush()
# Ended at once with the command's code. A normal exit waits for the watcher's pipeline, which
# cannot be stopped while it reads, so it never came (and [Environment]::Exit took 2.2 s).
[void][MeshLess.Native]::TerminateProcess([MeshLess.Native]::GetCurrentProcess(), [BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$meshlessCode), 0))
