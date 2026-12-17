# What rollout.py reports for a PC, as one line of JSON: the installed pipe's SHA-256, the
# service's state and, when $updateLog names an update's transcript, how that update ended.
# It changes nothing.
$exe = Join-Path $env:ProgramFiles 'MeshLess\MeshLess-pipe.exe'
$service = Get-Service MeshLess-pipe -ErrorAction SilentlyContinue
$report = [ordered]@{
    sha256  = if (Test-Path $exe) { (Get-FileHash $exe).Hash.ToLower() } else { $null }
    service = if ($service) { "$($service.Status)" } else { 'not installed' }
}
if ($updateLog -and (Test-Path $updateLog)) {
    $report.update = (Select-String $updateLog -Pattern 'set up on this PC|^failed:' | Select-Object -Last 1).Line
}
$report | ConvertTo-Json -Compress
