# The end of the one-file installer the site hands out (worker/src/installer). The lines above it
# in that file set $Hub, $DeviceId, $DeviceToken, $AdminKey, and $InstallFiles: this folder's
# scripts by name. It asks for administrator rights, then runs install.ps1 with those values.
$ErrorActionPreference = 'Stop'
$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    # -NoExit keeps the new window open, so what happened can be read there.
    Start-Process powershell.exe -Verb RunAs -ArgumentList "-NoProfile -NoExit -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    exit
}
$folder = Join-Path ([IO.Path]::GetTempPath()) "MeshLess-install-$PID"
New-Item -ItemType Directory -Force $folder | Out-Null
try {
    foreach ($file in $InstallFiles.GetEnumerator()) {
        [IO.File]::WriteAllText((Join-Path $folder $file.Key), $file.Value)
    }
    & (Join-Path $folder 'install.ps1') -Hub $Hub -DeviceId $DeviceId -DeviceToken $DeviceToken -AdminKey $AdminKey
    Write-Host 'Done. Delete the installer file now: it holds this PC''s secret token.'
} finally {
    Remove-Item $folder -Recurse -Force
}
