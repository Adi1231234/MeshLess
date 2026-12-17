# The end of the one-file installer the site hands out (worker/src/installer). The lines above it
# in that file set $Hub, $DeviceId, $ClaimCode, $AdminKey, and $InstallFiles: this folder's
# scripts by name. It asks for administrator rights, trades the one-time code for the PC's token
# (worker/src/claim), runs install.ps1 with those values, and deletes itself once the install
# succeeded.
$ErrorActionPreference = 'Stop'
# 32-bit Windows PowerShell on 64-bit Windows hands over to the 64-bit one (install.ps1 refuses
# it), through Sysnative: from a 32-bit program System32 leads to the 32-bit copy.
if ([Environment]::Is64BitOperatingSystem -and -not [Environment]::Is64BitProcess) {
    & "$env:SystemRoot\Sysnative\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $PSCommandPath
    exit $LASTEXITCODE
}
$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    # -NoExit keeps the new window open, so what happened can be read there.
    Start-Process powershell.exe -Verb RunAs -ArgumentList "-NoProfile -NoExit -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    exit
}
# The token is never in this file: Windows PowerShell writes a script like this one, whole, into
# its event log, which every person signed in here can read. curl.exe, as release.ps1 uses: Windows
# PowerShell 5.1's own web cmdlets may not offer TLS 1.2.
$claimed = curl.exe -fsS -X POST -H "Authorization: Bearer $ClaimCode" "$Hub/api/devices/claim?id=$DeviceId"
if ($LASTEXITCODE) {
    throw "The hub did not take this installer's code (curl exit code $LASTEXITCODE). It works until its PC first connects, for a day at most: download a new installer from the site."
}
$DeviceToken = ($claimed | ConvertFrom-Json).token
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
    Write-Host "Done. The installer file deleted itself: $PSCommandPath"
} catch {
    Write-Warning "Done, but the installer file could not delete itself ($_). Delete it, it is of no more use: $PSCommandPath"
}
