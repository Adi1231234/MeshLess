# Runs a command given as text as powershell.exe -File runs a script, and returns its exit code.
# - It is the function `command` (the run_command argument it came as), alone in a pipeline of its
#   own that ends in Out-Default, so the console host shows what it writes as for a script: errors
#   in its error view, warnings as "WARNING: ...". An error names `command` as its source: a script
#   block would be named by all its text, and called from a line of ours, that line was shown too.
# - In a pipeline of its own, `exit N` ends only that pipeline and leaves N in $LASTEXITCODE.
# - An error that stops one statement (a command not found, a .NET method's exception) is written
#   out and the next statement runs, as in a script. So no try encloses the command: inside one,
#   such an error would stop the whole command.
# - An error that stops the command (`throw`, -ErrorAction Stop) is written out and the code is 1.
# - The command is parsed here, so a syntax error is written out too (code 1).
function Invoke-MeshLessCommand([string]$Source) {
  $global:LASTEXITCODE = $null
  try {
    ${function:global:command} = [ScriptBlock]::Create($Source)
    $nested = [powershell]::Create([Management.Automation.RunspaceMode]::CurrentRunspace)
    try {
      [void]$nested.AddCommand('command')
      $nested.Commands.Commands[0].MergeMyResults('Error', 'Output')  # as the host's own pipeline does
      [void]$nested.AddCommand('Out-Default').Invoke()
    } finally { $nested.Dispose() }
  } catch {
    $inner = $_.Exception.InnerException  # the method call (Create, Invoke) wraps what stopped it
    $(if ($inner -is [Management.Automation.IContainsErrorRecord]) { $inner.ErrorRecord } else { $_ }) | Out-Default
    $global:LASTEXITCODE = 1
  }
  ConvertTo-MeshLessExitCode $global:LASTEXITCODE
}

# An exit code as Windows keeps it, 32 bits, shown signed as PowerShell does: a crashed program
# leaves -1073741819 in $LASTEXITCODE. A command may set that to anything; what is no number is 1.
function ConvertTo-MeshLessExitCode($Code) {
  if ($null -eq $Code) { return 0 }
  $value = 0
  if ([int]::TryParse("$Code", [ref]$value)) { $value } else { 1 }
}
