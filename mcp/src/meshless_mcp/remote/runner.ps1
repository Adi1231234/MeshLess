# Runs one command for run_command (run.py), after jobs.ps1 and invoke.ps1. The MCP keeps stdin
# open while it waits; the line after this script is the command, base64 of its UTF-8.
$ProgressPreference = 'SilentlyContinue'
# Our output goes out as UTF-8, not through the console's code page, which turned Hebrew into ??.
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
$meshJob = Enter-MeshJob
$meshSource = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($meshIn.ReadLine()))
# This runs outside sshd's job (boot.ps1), and sshd does not stop a command whose channel closes.
# So when stdin closes first (the MCP's timeout, a cut connection, the MCP gone) the whole job is
# ended here: the command, everything it started, and this PowerShell.
$meshWatch = [powershell]::Create()
[void]$meshWatch.AddScript({ param($in, $job) while ($in.Read() -ge 0) {}; [void][MeshLife.Native]::TerminateJobObject($job, 1) }).AddArgument($meshIn).AddArgument($meshJob)
[void]$meshWatch.BeginInvoke()
$meshCode = Invoke-MeshCommand $meshSource '*>&1 | Out-String -Stream -Width 160 | ForEach-Object { [Console]::Out.WriteLine($_) }'
# The command ended: what it left running on purpose (Start-Process) keeps running.
if ((Get-MeshJobCount $meshJob) -gt 1) { Set-MeshJobKill $meshJob $false }
# Ended at once with the command's code. A normal exit waits for the watcher's pipeline, which
# cannot be stopped while it reads, so it never came (and [Environment]::Exit took 2.2 s).
[Console]::Out.Flush()
[void][MeshLife.Native]::TerminateProcess([MeshLife.Native]::GetCurrentProcess(), [uint32]$meshCode)
