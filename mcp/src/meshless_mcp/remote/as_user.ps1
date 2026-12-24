# For a command to run as the person signed in at the screen, once it arrived. This PowerShell
# started in the session at the screen then; when the screen has gone to another session since (a
# user switch), the command is not run here and run.py runs it in a new one. The exit code tells
# the pipe that no command ran, so the PC's log has no entry for it (notRun, internal/sshd/clock.go).
if ([Diagnostics.Process]::GetCurrentProcess().SessionId -ne [MeshLess.Native]::WTSGetActiveConsoleSessionId()) {
  $meshlessStatus.WriteLine('MeshLess-moved')
  $meshlessStatus.Flush()
  exit 0x4D4C0001
}
