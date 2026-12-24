# Adds a key to the ones this PC lets in over SSH, or with -Only makes it the only one, and restarts
# the service, which reads them once, at its start. Typed into the PC's terminal by terminal.py and
# run in a process of its own, since the service's stop ends the terminal.
param([string] $Key, [switch] $Only)
$ErrorActionPreference = 'Stop'
foreach ($part in 'lib', 'pipe', 'service') { . "$env:ProgramFiles\MeshLess\$part.ps1" }
$config = Read-PipeConfig
# Typed as an array: the service does not start on a config whose admin_keys is one text.
[string[]] $keys = @(if (-not $Only) { $config.admin_keys }) + $Key | Where-Object { $_ } | Select-Object -Unique
$config | Add-Member admin_keys $keys -Force
Set-PlainText $PipeConfig ($config | ConvertTo-Json -Depth 10)
try { Stop-PipeService } finally { Start-Service $PipeService }
