# The MeshLess-pipe service: its program, its config and SSH host key (readable only by SYSTEM
# and administrators) and its registration with Windows. It runs as SYSTEM.

$PipeService = 'MeshLess-pipe'
$PipeHome = Join-Path $env:ProgramFiles 'MeshLess'
$PipeProgram = Join-Path $PipeHome 'MeshLess-pipe.exe'
$MeshLessData = Join-Path $env:ProgramData 'MeshLess'
$PipeConfig = Join-Path $MeshLessData 'pipe.json'
# The uninstaller stays beside the program: the service starts it when the site removes the PC.
$UninstallerFiles = 'uninstall.ps1', 'lib.ps1', 'pipe.ps1'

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
# the key is added to the ones it had.
function Write-PipeConfig([string] $Hub, [string] $DeviceId, [string] $DeviceToken, [string] $AdminKey) {
    New-Item -ItemType Directory -Force $MeshLessData | Out-Null
    Protect-AdminOnly $MeshLessData
    $config = [ordered]@{}
    foreach ($field in @((Read-PipeConfig).PSObject.Properties)) { $config[$field.Name] = $field.Value }
    $given = [ordered]@{ hub = $Hub; id = $DeviceId; token = $DeviceToken }
    foreach ($name in $given.Keys) { if ($given[$name]) { $config[$name] = $given[$name] } }
    if (-not ($config.hub -and $config.id -and $config.token)) {
        throw 'Give -Hub, -DeviceId and -DeviceToken: this PC has no earlier install to keep them from.'
    }
    $config.admin_keys = @(@($config.admin_keys) + $AdminKey.Trim() | Where-Object { $_ } | Select-Object -Unique)
    Set-PlainText $PipeConfig ($config | ConvertTo-Json -Depth 10)
}

function Install-MeshLessPipe([string] $Hub, [string] $DeviceId, [string] $DeviceToken,
                              [string] $AdminKey, [string] $Version, [string] $PipeExe) {
    Write-PipeConfig $Hub $DeviceId $DeviceToken $AdminKey
    $new = Save-NewPipeProgram $Version $PipeExe
    Remove-PipeService
    Move-Item $new $PipeProgram -Force
    Copy-Item ($UninstallerFiles | ForEach-Object { Join-Path $PSScriptRoot $_ }) $PipeHome -Force
    Invoke-Checked $PipeProgram @('service', 'install', '--config', $PipeConfig)
    Invoke-Checked $PipeProgram @('service', 'start', '--config', $PipeConfig)
}

# Stops the service and takes it out of Windows, when it is there.
function Remove-PipeService {
    if (-not (Get-Service $PipeService -ErrorAction SilentlyContinue)) { return }
    Stop-Service $PipeService
    Wait-PipeProgramFree
    Invoke-Checked $PipeProgram @('service', 'uninstall', '--config', $PipeConfig)
}

# Windows reports the service stopped a moment before its processes (the service and any screen
# helper) end and let go of the program. Only processes of this program are waited for: a
# `MeshLess-pipe forward` run from elsewhere on the same PC never ends on its own. WaitForExit,
# since Wait-Process throws for a process that ends while it starts waiting.
function Wait-PipeProgramFree {
    $filter = "ExecutablePath = '$($PipeProgram -replace '\\', '\\')'"
    foreach ($p in @(Get-CimInstance Win32_Process -Filter $filter)) {
        Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue | ForEach-Object { [void]$_.WaitForExit(30000) }
    }
}

# Tells the hub, while the program and its token are still here, so the site shows the PC as
# uninstalled. Best effort: the uninstall goes on without it (the program says why it failed).
function Send-UninstallReport {
    if (-not ((Test-Path $PipeProgram) -and (Test-Path $PipeConfig))) { return }
    try {
        & $PipeProgram report-uninstall --config $PipeConfig
        if ($LASTEXITCODE) { throw "report-uninstall exited with code $LASTEXITCODE" }
    } catch { Write-Warning "Going on without telling the hub: $_" }
}

# Removes the service, its program and its data (config, SSH host key, log).
function Uninstall-MeshLessPipe {
    Send-UninstallReport
    # A folder that is some process's working folder cannot be deleted, this one's included.
    Set-Location $env:SystemRoot; [Environment]::CurrentDirectory = $env:SystemRoot
    Remove-PipeService
    foreach ($dir in $PipeHome, $MeshLessData) {
        if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
    }
}
