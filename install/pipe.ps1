# The MeshLess-pipe service: its program, its config, device key and SSH host key (readable only
# by SYSTEM and administrators). It runs as SYSTEM. Its registration with Windows is service.ps1's, the
# replacing of its program on an update swap.ps1's.

$PipeService = 'MeshLess-pipe'
$PipeHome = Join-Path $env:ProgramFiles 'MeshLess'
$PipeProgram = Join-Path $PipeHome 'MeshLess-pipe.exe'
$MeshLessData = Join-Path $env:ProgramData 'MeshLess'
$PipeConfig = Join-Path $MeshLessData 'pipe.json'
# The uninstaller stays beside the program: the service starts it when the site removes the PC.
$UninstallerFiles = 'uninstall.ps1', 'lib.ps1', 'pipe.ps1', 'service.ps1'

# Puts the new program beside the old one, which the running service still holds; answers its path.
# A release's program is checked against GitHub's digest of it (release.ps1).
function Save-NewPipeProgram([string] $Version, [string] $PipeExe) {
    New-Item -ItemType Directory -Force $PipeHome | Out-Null
    $new = Join-Path $PipeHome 'MeshLess-pipe.new'
    if ($PipeExe) { Copy-Item $PipeExe $new -Force }
    else { Save-ReleasePipe $Version $new }
    $new
}

# The config of the earlier install, or $null. UTF-8 as Set-PlainText wrote it: Windows PowerShell
# reads a file without a byte order mark as the PC's ANSI code page.
function Read-PipeConfig {
    if (Test-Path $PipeConfig) { Get-Content $PipeConfig -Raw -Encoding UTF8 | ConvertFrom-Json }
}

# The earlier install's config with the values given put in: every field not given is kept, and
# the keys are added to the ones it had. Only the hub is needed: a PC with no id and token asks the
# hub to join (docs/protocol.md, "Adding a PC by approval"), and one with an id but no token signs
# in with its device key.
function Write-PipeConfig([string] $Hub, [string] $DeviceId, [string] $DeviceToken, [string[]] $AdminKey) {
    New-Item -ItemType Directory -Force $MeshLessData | Out-Null
    Protect-AdminOnly $MeshLessData
    $config = [ordered]@{}
    foreach ($field in @((Read-PipeConfig).PSObject.Properties)) { $config[$field.Name] = $field.Value }
    $given = [ordered]@{ hub = $Hub; id = $DeviceId; token = $DeviceToken }
    foreach ($name in $given.Keys) { if ($given[$name]) { $config[$name] = $given[$name] } }
    if (-not $config.hub) { throw 'Give -Hub: this PC has no earlier install to keep it from.' }
    if ($config.token -and -not $config.id) { throw 'Give -DeviceId with -DeviceToken.' }
    $keys = @($config.admin_keys) + @($AdminKey | ForEach-Object { "$_".Trim() })
    $config.admin_keys = @($keys | Where-Object { $_ } | Select-Object -Unique)
    Set-PlainText $PipeConfig ($config | ConvertTo-Json -Depth 10)
}

# The config is written first, so a token given here is kept for a run after a failure.
function Install-MeshLessPipe([string] $Hub, [string] $DeviceId, [string] $DeviceToken,
                              [string[]] $AdminKey, [string] $Version, [string] $PipeExe) {
    Write-PipeConfig $Hub $DeviceId $DeviceToken $AdminKey
    Complete-PipeServiceDeletion
    $new = Save-NewPipeProgram $Version $PipeExe
    Copy-Item ($UninstallerFiles | ForEach-Object { Join-Path $PSScriptRoot $_ }) $PipeHome -Force
    try {
        if (Get-Service $PipeService -ErrorAction SilentlyContinue) { Update-PipeProgram $new }
        else { Add-PipeService $new }
    } finally { Remove-AsidePipeProgram }
}

# Tells the hub, while the program and its token or key are still here, so the site shows the PC as
# uninstalled. Best effort: the uninstall goes on without it (the program says why it failed).
function Send-UninstallReport {
    if (-not ((Test-Path $PipeProgram) -and (Test-Path $PipeConfig))) { return }
    try {
        & $PipeProgram report-uninstall --config $PipeConfig
        if ($LASTEXITCODE) { throw "report-uninstall exited with code $LASTEXITCODE" }
    } catch { Write-Warning "Going on without telling the hub: $_" }
}

# Removes the service, its program and its data (config, device key, SSH host key, log).
function Uninstall-MeshLessPipe {
    Send-UninstallReport
    # A folder that is some process's working folder cannot be deleted, this one's included.
    Set-Location $env:SystemRoot; [Environment]::CurrentDirectory = $env:SystemRoot
    Remove-PipeService
    foreach ($dir in $PipeHome, $MeshLessData) {
        if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
    }
}
