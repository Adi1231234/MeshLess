# For a command to run as the person signed in at the screen, once it arrived. This PowerShell
# started in the session at the screen then; when the screen has gone to another session since (a
# user switch), the command is not run here and run.py runs it in a new one.
if ([Diagnostics.Process]::GetCurrentProcess().SessionId -ne [MeshLess.Native]::WTSGetActiveConsoleSessionId()) {
  $meshlessStatus.WriteLine('MeshLess-moved')
  $meshlessStatus.Flush()
  exit 1
}
