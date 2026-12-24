# Adds a key to the ones this PC lets in over SSH, unless it is there; with -Remove, a key's base64,
# removes that one. Every other line stays as it is. Then restarts the service, which reads the keys
# once, at its start. Typed into the PC's terminal by terminal.py and run in a process of its own,
# since the service's stop ends the terminal.
param([string] $Key, [string] $Remove)
$ErrorActionPreference = 'Stop'
foreach ($part in 'lib', 'pipe', 'service') { . "$env:ProgramFiles\MeshLess\$part.ps1" }
$config = Read-PipeConfig
# Typed as an array: the service does not start on a config whose admin_keys is one text.
[string[]] $keys = @($config.admin_keys | Where-Object { $_ -and (-not $Remove -or (-split $_) -cnotcontains $Remove) })
if ((-split "$keys") -cnotcontains (-split $Key)[1]) { $keys += $Key }
$config | Add-Member admin_keys $keys -Force
Set-PlainText $PipeConfig ($config | ConvertTo-Json -Depth 10)
try { Stop-PipeService } finally { Start-Service $PipeService }
