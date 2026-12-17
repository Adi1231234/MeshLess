# Runs the command that arrived (ready.ps1) and tells its exit code. The SSH server inside
# MeshLess-pipe ends the command and everything it started if the channel closes first (the MCP's
# timeout, a cut connection); what an ended command left running on purpose (Start-Process) goes on.
$meshlessCode = Invoke-MeshLessCommand ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($meshlessLine)))
[Console]::Out.Flush()
$meshlessStatus.WriteLine("MeshLess-exit $meshlessCode")
$meshlessStatus.Flush()
exit $meshlessCode
