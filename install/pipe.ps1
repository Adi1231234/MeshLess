# The MeshLess-pipe service: its program, its config and SSH host key (readable only by SYSTEM
# and administrators) and its registration with Windows. It runs as SYSTEM.

$PipeHome = Join-Path $env:ProgramFiles 'MeshLess'
$PipeRelease = 'https://github.com/Adi1231234/MeshLess/releases/latest/download/MeshLess-pipe.exe'
# The uninstaller stays beside the program: the service starts it when the site removes the PC.
$Uninstaller = 'uninstall.ps1', 'lib.ps1', 'pipe.ps1'

function Get-PipeProgram([string] $PipeExe) {
    New-Item -ItemType Directory -Force $PipeHome | Out-Null
    $target = Join-Path $PipeHome 'MeshLess-pipe.exe'
    $download = Join-Path $PipeHome 'MeshLess-pipe.new'
    if ($PipeExe) { Copy-Item $PipeExe $download -Force }
    else { Invoke-Checked curl.exe @('-fsSL', '-o', $download, $PipeRelease) }
    $target, $download
}

function Write-PipeConfig([string] $Hub, [string] $DeviceId, [string] $DeviceToken, [string] $AdminKey) {
    New-Item -ItemType Directory -Force $MeshLessData | Out-Null
    Protect-AdminOnly $MeshLessData
    $path = Join-Path $MeshLessData 'pipe.json'
    $config = [ordered]@{ hub = $Hub; id = $DeviceId; token = $DeviceToken
        admin_keys = @($AdminKey.Trim()) }
    Set-PlainText $path ($config | ConvertTo-Json)
    $path
}

function Install-MeshLessPipe([string] $Hub, [string] $DeviceId, [string] $DeviceToken,
                              [string] $AdminKey, [string] $PipeExe) {
    $exe, $download = Get-PipeProgram $PipeExe
    $config = Write-PipeConfig $Hub $DeviceId $DeviceToken $AdminKey
    Remove-PipeService $exe $config
    Set-FolderCase $PipeHome; Set-FolderCase $MeshLessData
    Move-Item $download $exe -Force         # replaced only once the old service has stopped
    Copy-Item ($Uninstaller | ForEach-Object { Join-Path $PSScriptRoot $_ }) $PipeHome -Force
    Invoke-Checked $exe @('service', 'install', '--config', $config)
    Invoke-Checked $exe @('service', 'start', '--config', $config)
}

# Stops the service and takes it out of Windows, when it is there.
function Remove-PipeService([string] $Exe, [string] $Config) {
    if (-not (Get-Service MeshLess-pipe -ErrorAction SilentlyContinue)) { return }
    Stop-Service MeshLess-pipe
    # Windows reports the service stopped a moment before its processes (the service and any
    # screen helper) end and let go of the exe. WaitForExit, since Wait-Process throws for a
    # process that ends while it starts waiting.
    foreach ($p in @(Get-Process MeshLess-pipe -ErrorAction SilentlyContinue)) { [void]$p.WaitForExit(30000) }
    Invoke-Checked $Exe @('service', 'uninstall', '--config', $Config)
}

# Tells the hub, while the program and its token are still here, so the site shows the PC as
# uninstalled. Best effort: an unreachable hub or an older program does not stop the uninstall.
function Send-UninstallReport([string] $Exe, [string] $Config) {
    if (-not ((Test-Path $Exe) -and (Test-Path $Config))) { return }
    try { & $Exe report-uninstall --config $Config } catch { Write-Warning "The hub was not told: $_" }
}

# Removes the service, its program and its data (config, SSH host key, log).
function Uninstall-MeshLessPipe {
    $exe = Join-Path $PipeHome 'MeshLess-pipe.exe'
    $config = Join-Path $MeshLessData 'pipe.json'
    Send-UninstallReport $exe $config
    # A folder that is some process's working folder cannot be deleted, this one's included.
    Set-Location $env:SystemRoot; [Environment]::CurrentDirectory = $env:SystemRoot
    Remove-PipeService $exe $config
    foreach ($dir in $PipeHome, $MeshLessData) {
        if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
    }
}
