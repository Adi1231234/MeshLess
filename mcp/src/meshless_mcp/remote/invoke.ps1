# Runs a command given as text and returns its exit code, as powershell.exe running it as a
# script would. $Capture is the redirection its output goes through, every stream merged.
# - In a pipeline of its own, `exit N` ends only that pipeline and leaves N in $LASTEXITCODE.
# - An error that stops one statement (a command not found, a .NET method's exception) is written
#   out and the next statement runs, as in a script. So no try encloses the command: inside one,
#   such an error would stop the whole command.
# - An error that stops the command (`throw`, -ErrorAction Stop) is written out and the code is 1.
# - The command is parsed here, so a syntax error is written out too (code 1), and a command
#   ending in a comment cannot comment out what follows it.
function Invoke-MeshLessCommand([string]$Source, [string]$Capture) {
  $global:LASTEXITCODE = $null
  try {
    Invoke-MeshLessPipeline 'param($meshlessBlock) & $meshlessBlock' ([ScriptBlock]::Create($Source)) $Capture
  } catch {
    $inner = $_.Exception.InnerException  # the method call (Create, Invoke) wraps what stopped it
    $stopped = if ($inner -is [Management.Automation.IContainsErrorRecord]) { $inner.ErrorRecord } else { $_ }
    Invoke-MeshLessPipeline 'param($meshlessError) $meshlessError' $stopped $Capture
    $global:LASTEXITCODE = 1
  }
  ConvertTo-MeshLessExitCode $global:LASTEXITCODE
}

function Invoke-MeshLessPipeline([string]$Script, $Argument, [string]$Capture) {
  $nested = [powershell]::Create([Management.Automation.RunspaceMode]::CurrentRunspace)
  try { [void]$nested.AddScript("$Script $Capture").AddArgument($Argument).Invoke() }
  finally { $nested.Dispose() }
}

# An exit code as Windows keeps it, 32 bits, shown signed as PowerShell does: a crashed program
# leaves -1073741819 in $LASTEXITCODE. A command may set that to anything; what is no number is 1.
function ConvertTo-MeshLessExitCode($Code) {
  if ($null -eq $Code) { return 0 }
  $value = 0
  if ([int]::TryParse("$Code", [ref]$value)) { $value } else { 1 }
}
