# Runs before runner.ps1 when the command is to run as the person signed in at the screen. A
# MeshLess-pipe older than that feature ignores the request and starts the command as SYSTEM:
# then it is not run, and the reply says why.
if ([Security.Principal.WindowsIdentity]::GetCurrent().IsSystem) {
  [Console]::Out.WriteLine("Not run: this PC's MeshLess-pipe is too old to run a command as the signed-in user. Update it.")
  [Console]::Out.Flush()
  [void][MeshLess.Native]::TerminateProcess([MeshLess.Native]::GetCurrentProcess(), 1)
}
