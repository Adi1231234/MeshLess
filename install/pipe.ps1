# The meshless-pipe service: its program, its config (readable only by SYSTEM and administrators)
# and its registration with Windows.

$PipeHome = Join-Path $env:ProgramFiles 'meshless'
$PipeRelease = 'https://github.com/Adi1231234/meshless/releases/latest/download/meshless-pipe.exe'

function Get-PipeProgram([string] $PipeExe) {
    New-Item -ItemType Directory -Force $PipeHome | Out-Null
    $target = Join-Path $PipeHome 'meshless-pipe.exe'
    $download = Join-Path $PipeHome 'meshless-pipe.new'
    if ($PipeExe) { Copy-Item $PipeExe $download -Force }
    else { Invoke-Checked curl.exe @('-fsSL', '-o', $download, $PipeRelease) }
    $target, $download
}

function Write-PipeConfig([string] $Hub, [string] $DeviceId, [string] $DeviceToken) {
    New-Item -ItemType Directory -Force $MeshlessData | Out-Null
    Protect-AdminOnly $MeshlessData
    $path = Join-Path $MeshlessData 'pipe.json'
    $config = [ordered]@{ hub = $Hub; id = $DeviceId; token = $DeviceToken; ports = @('22', '5900') }
    Set-PlainText $path ($config | ConvertTo-Json)
    $path
}

function Install-MeshlessPipe([string] $Hub, [string] $DeviceId, [string] $DeviceToken, [string] $PipeExe) {
    $exe, $download = Get-PipeProgram $PipeExe
    $config = Write-PipeConfig $Hub $DeviceId $DeviceToken
    if (Get-Service meshless-pipe -ErrorAction SilentlyContinue) {
        Stop-Service meshless-pipe
        Invoke-Checked $exe @('service', 'uninstall', '--config', $config)
    }
    Move-Item $download $exe -Force         # replaced only once the old service has stopped
    Invoke-Checked $exe @('service', 'install', '--config', $config)
    Invoke-Checked $exe @('service', 'start', '--config', $config)
}
