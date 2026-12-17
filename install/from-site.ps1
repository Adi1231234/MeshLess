# The end of the one-file installer the site hands out (worker/src/installer). The lines above it
# in that file set $Hub, $DeviceId, $DeviceToken, $AdminKey, and $InstallFiles: this folder's
# scripts by name. It asks for administrator rights, then runs install.ps1 with those values, and
# deletes itself once the install succeeded: it holds the PC's secret token.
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
} finally {
    Remove-Item $folder -Recurse -Force
}
# Reached only when the install succeeded: after a failure the file stays, to be run again.
# PowerShell read the whole file before running it, so deleting it now is safe.
try {
    Remove-Item -LiteralPath $PSCommandPath -Force
    Write-Host "Done. The installer file held this PC's secret token, so it deleted itself: $PSCommandPath"
} catch {
    Write-Warning "Done, but the installer file could not delete itself ($_). Delete $PSCommandPath now: it holds this PC's secret token."
}
