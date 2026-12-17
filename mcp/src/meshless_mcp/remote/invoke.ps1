# Runs a command given as text and returns its exit code, as powershell.exe running it as a
# script would. $Capture is the redirection its output goes through, every stream merged.
# - In a pipeline of its own, `exit N` ends only that pipeline and leaves N in $LASTEXITCODE.
# - An error that stops the command (`throw`, -ErrorAction Stop) is written out and the code is 1.
# - The command is parsed here, so a syntax error is written out too (code 1), and a command
#   ending in a comment cannot comment out what follows it.
function Invoke-MeshLessCommand([string]$Source, [string]$Capture) {
  $run = 'param($meshlessSource) & { ' +
    'try { $meshlessBlock = [ScriptBlock]::Create($meshlessSource) } catch { $_; $global:LASTEXITCODE = 1; return }; ' +
    'try { & $meshlessBlock } catch { $_; $global:LASTEXITCODE = 1 } } ' + $Capture
  $global:LASTEXITCODE = $null
  $nested = [powershell]::Create([Management.Automation.RunspaceMode]::CurrentRunspace)
  try { [void]$nested.AddScript($run).AddArgument($Source).Invoke() }
  finally { $nested.Dispose() }
  if ($null -eq $global:LASTEXITCODE) { 0 } else { $global:LASTEXITCODE }
}
