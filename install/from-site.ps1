# The end of the one-file installer the site hands out (worker/src/installer). The lines above it
# in that file set $Hub, $AdminKey (the operators' keys, an array), $InstallFiles (this folder's
# scripts by name) and, in the installer with a code, $DeviceId and $ClaimCode. It asks for
# administrator rights, trades the one-time code for the PC's token (worker/src/claim) when it has
# one, runs install.ps1 with those values, and deletes itself once the install succeeded. Without a
# code the PC asks the hub to join once installed (docs/protocol.md, "Adding a PC by approval").
# Run as administrator it is given where the file itself is, when it runs a copy.
$ErrorActionPreference = 'Stop'
# The installer without a code closes its window the moment it is done; a failure stays on screen
# until Enter, so it can be read. The one with a code keeps its window open either way (-NoExit).
trap {
    if ($ClaimCode) { break }
    Write-Host "MeshLess was not installed: $_" -ForegroundColor Red
    Read-Host 'Press Enter to close' | Out-Null
    exit 1
}
# 32-bit Windows PowerShell on 64-bit Windows hands over to the 64-bit one (install.ps1 refuses
# it), through Sysnative: from a 32-bit program System32 leads to the 32-bit copy.
if ([Environment]::Is64BitOperatingSystem -and -not [Environment]::Is64BitProcess) {
    & "$env:SystemRoot\Sysnative\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $PSCommandPath @args
    exit $LASTEXITCODE
}
$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    # The administrator's process is of another logon, which does not have the drives mapped in
    # this one (measured in docs/findings.md): a file on M:\ is not there for it. So it runs a copy
    # in this user's own temporary folder, and is told the file's path, a mapped drive's by the
    # share's own name, to delete the file once the install succeeded.
    $copy = Join-Path ([IO.Path]::GetTempPath()) "MeshLess-setup-$PID.ps1"
    Copy-Item -LiteralPath $PSCommandPath $copy
    $share = (Get-Item -LiteralPath $PSCommandPath).PSDrive.DisplayRoot
    $original = if ($share) { $share + $PSCommandPath.Substring(2) } else { $PSCommandPath }
    # -NoExit keeps the new window open, so what happened can be read there.
    $stay = if ($ClaimCode) { '-NoExit ' } else { '' }
    try { Start-Process powershell.exe -Verb RunAs -ArgumentList "-NoProfile $stay-ExecutionPolicy Bypass -File `"$copy`" `"$original`"" }
    catch { Remove-Item -LiteralPath $copy; throw }  # the user said no to administrator rights
    exit
}
$original = if ($args) { $args[0] } else { $PSCommandPath }
# The PC's token for this file's code. The token is never in this file: Windows PowerShell writes a
# script like this one, whole, into its event log, which every person signed in here can read. So
# the hub gives the token for the code once, and never again to whoever reads the code there. When
# it refuses because an earlier run of this file got the token and kept it in pipe.json (which only
# administrators can read), $null: install.ps1 keeps that one, or the device key the PC has moved
# to since. curl.exe, as release.ps1 uses:
# Windows PowerShell 5.1's own web cmdlets may not offer TLS 1.2.
function Get-ClaimedToken {
    $reply = @(curl.exe -sS -X POST -w "`n%{http_code}" -H "Authorization: Bearer $ClaimCode" "$Hub/api/devices/claim?id=$DeviceId")
    if ($LASTEXITCODE) { throw "The hub could not be reached (curl exit code $LASTEXITCODE). Run this file again once the PC is online." }
    $status = $reply[-1]
    if ($status -eq '200') { return ($reply[0..($reply.Count - 2)] -join "`n" | ConvertFrom-Json).token }
    if ($status -ne '401') { throw "The hub answered HTTP $status to this installer's code. Run this file again later." }
    $kept = Read-PipeConfig
    if ($kept.id -eq $DeviceId) { return $null }
    throw "The hub refused this installer's code: it works once, for a day at most, and this PC does not have the token it bought. If the file did not run here before, someone else may have used its code: delete this PC on the site and add it again, which gives a new installer file."
}
$folder = Join-Path ([IO.Path]::GetTempPath()) "MeshLess-install-$PID"
New-Item -ItemType Directory -Force $folder | Out-Null
try {
    foreach ($file in $InstallFiles.GetEnumerator()) {
        [IO.File]::WriteAllText((Join-Path $folder $file.Key), $file.Value)
    }
    . (Join-Path $folder 'pipe.ps1')  # Read-PipeConfig
    $given = @{ Hub = $Hub; AdminKey = $AdminKey }
    if ($ClaimCode) { $given.DeviceId = $DeviceId; $given.DeviceToken = Get-ClaimedToken }
    & (Join-Path $folder 'install.ps1') @given
} finally {
    Remove-Item $folder -Recurse -Force
    if ($original -ne $PSCommandPath) { Remove-Item -LiteralPath $PSCommandPath -Force }  # the copy
}
# Reached only when the install succeeded: after a failure the file stays, to be run again, which
# installs with the token kept in pipe.json once the first run got that far.
# PowerShell read the whole file before running it, so deleting it now is safe.
try {
    Remove-Item -LiteralPath $original -Force
    Write-Host "Done. The installer file deleted itself: $original"
} catch {
    Write-Warning "Done, but the installer file could not delete itself ($_). Delete it, it is of no more use: $original"
}
