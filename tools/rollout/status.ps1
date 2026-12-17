# What rollout.py reports for a PC, as one line of JSON, after install/pipe.ps1 (its paths and
# names): the installed pipe's version (from v0.8.4, which has `MeshLess-pipe version`) and
# SHA-256, the service's state and, when $updateResult names an update's result file, how that
# update ended; that update's files are then removed. It changes nothing else.
function Get-PipeVersion {
    $out = & $PipeProgram version 2>$null
    if ($LASTEXITCODE) { $null } else { "$out".Trim() }  # an older pipe has no such command
}
$installed = Test-Path $PipeProgram
$service = Get-Service $PipeService -ErrorAction SilentlyContinue
$report = [ordered]@{
    version = if ($installed) { Get-PipeVersion } else { $null }
    sha256  = if ($installed) { (Get-FileHash $PipeProgram).Hash.ToLower() } else { $null }
    service = if ($service) { "$($service.Status)" } else { 'not installed' }
}
if ($updateResult) {
    $report.update = if (Test-Path $updateResult) { (Get-Content $updateResult -Raw).Trim() }
    Remove-Item $updateResult, $updateScript -Force -ErrorAction SilentlyContinue
}
$report | ConvertTo-Json -Compress
exit 0  # the report is the answer, not the version probe's exit code
