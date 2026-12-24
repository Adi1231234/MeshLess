# The MeshLess-pipe service: its program, its config, device key and SSH host key (readable only
# by SYSTEM and administrators). It runs as SYSTEM. Its registration with Windows is service.ps1's, the
# replacing of its program on an update swap.ps1's.

$PipeService = 'MeshLess-pipe'
$PipeHome = Join-Path $env:ProgramFiles 'MeshLess'
$PipeProgram = Join-Path $PipeHome 'MeshLess-pipe.exe'
$MeshLessData = Join-Path $env:ProgramData 'MeshLess'
$PipeConfig = Join-Path $MeshLessData 'pipe.json'
# These stay beside the program: the service starts the uninstaller when the site removes the PC,
# and the check of an update (swap.ps1, watch.ps1) outlives the folder the install ran from.
$KeptFiles = 'uninstall.ps1', 'lib.ps1', 'pipe.ps1', 'service.ps1', 'swap.ps1', 'watch.ps1'

# Puts the new program beside the old one, which the running service still holds; answers its path.
# A release's program is checked against GitHub's digest of it (release.ps1).
function Save-NewPipeProgram([string] $Version, [string] $Sha256, [string] $PipeExe) {
    New-Item -ItemType Directory -Force $PipeHome | Out-Null
    $new = Join-Path $PipeHome 'MeshLess-pipe.new'
    if ($PipeExe) { Copy-Item $PipeExe $new -Force }
    else { Save-ReleasePipe $Version $new $Sha256 }
    $new
}

# The config of the earlier install, or $null. UTF-8 as Set-PlainText wrote it: Windows PowerShell
# reads a file without a byte order mark as the PC's ANSI code page.
function Read-PipeConfig {
    if (Test-Path $PipeConfig) { Get-Content $PipeConfig -Raw -Encoding UTF8 | ConvertFrom-Json }
}

# The earlier install's config with the values given put in: every field not given is kept, and
# the keys are added to the ones it had. Only the hub is needed: a PC with no id asks the hub to
# join (docs/protocol.md, "Adding a PC by approval"), and one with an id signs in with its device
# key. A token from before PCs had keys is dropped: nothing reads it any more.
function Write-PipeConfig([string] $Hub, [string[]] $AdminKey) {
    New-Item -ItemType Directory -Force $MeshLessData | Out-Null
    Protect-AdminOnly $MeshLessData
    $config = [ordered]@{}
    foreach ($field in @((Read-PipeConfig).PSObject.Properties)) { $config[$field.Name] = $field.Value }
    $config.Remove('token')
    if ($Hub) { $config.hub = $Hub }
    if (-not $config.hub) { throw 'Give -Hub: this PC has no earlier install to keep it from.' }
    $keys = @($config.admin_keys) + @($AdminKey | ForEach-Object { "$_".Trim() })
    $config.admin_keys = @($keys | Where-Object { $_ } | Select-Object -Unique)
    Set-PlainText $PipeConfig ($config | ConvertTo-Json -Depth 10)
}

# The config is written first, so the values given here are kept for a run after a failure. An
# earlier update still being checked ends first, so there is one program to go back to; one whose
# check cannot end does not stop this repair.
function Install-MeshLessPipe([string] $Hub, [string[]] $AdminKey, [string] $Version, [string] $Sha256, [string] $PipeExe) {
    Write-PipeConfig $Hub $AdminKey
    try { Wait-PipeUpdateCheck } catch { Write-Warning "Going on with this install: $_" }
    Complete-PipeServiceDeletion
    $new = Save-NewPipeProgram $Version $Sha256 $PipeExe
    Copy-Item ($KeptFiles | ForEach-Object { Join-Path $PSScriptRoot $_ }) $PipeHome -Force
    try {
        if (Get-Service $PipeService -ErrorAction SilentlyContinue) { Update-PipeProgram $new }
        else { Add-PipeService $new }
    } finally {
        # A check that still runs needs the program put aside, and deletes it itself.
        if (-not (Get-PipeUpdateCheck)) { Remove-AsidePipeProgram }
    }
}

# Tells the hub, so the site shows the PC as uninstalled. The hub then refuses this PC's key for
# good, so only once the service is out, and while the program and the key are still here. Best
# effort: the uninstall goes on without it (the program says why it failed).
function Send-UninstallReport {
    if (-not ((Test-Path $PipeProgram) -and (Test-Path $PipeConfig))) { return }
    try {
        & $PipeProgram report-uninstall --config $PipeConfig
        if ($LASTEXITCODE) { throw "report-uninstall exited with code $LASTEXITCODE" }
    } catch { Write-Warning "Going on without telling the hub: $_" }
}

# Removes the service, its program and its data (config, device key, SSH host key, log).
function Uninstall-MeshLessPipe {
    # The check of an update would put a program back.
    Get-PipeUpdateCheck | Stop-ScheduledTask
    Remove-PipeUpdateCheck
    # A folder that is some process's working folder cannot be deleted, this one's included.
    Set-Location $env:SystemRoot; [Environment]::CurrentDirectory = $env:SystemRoot
    Remove-PipeService
    Send-UninstallReport
    foreach ($dir in $PipeHome, $MeshLessData) {
        if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
    }
}
