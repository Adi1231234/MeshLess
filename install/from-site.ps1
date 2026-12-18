# The end of the one-file installer the site hands out (worker/src/installer). The lines above it
# in that file set $Hub, $AdminKey (the operators' keys, an array) and $InstallFiles (this folder's
# scripts by name). It asks for administrator rights, runs install.ps1 with those values, and
# deletes itself once the install succeeded; the PC then asks the hub to join (docs/protocol.md,
# "Adding a PC by approval"). Run as administrator it is given where the file itself is, when it
# runs a copy.
$ErrorActionPreference = 'Stop'
# The window closes the moment it is done; a failure stays on screen until Enter, so it can be read.
trap {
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
    try { Start-Process powershell.exe -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$copy`" `"$original`"" }
    catch { Remove-Item -LiteralPath $copy; throw }  # the user said no to administrator rights
    exit
}
$original = if ($args) { $args[0] } else { $PSCommandPath }
$folder = Join-Path ([IO.Path]::GetTempPath()) "MeshLess-install-$PID"
New-Item -ItemType Directory -Force $folder | Out-Null
try {
    foreach ($file in $InstallFiles.GetEnumerator()) {
        [IO.File]::WriteAllText((Join-Path $folder $file.Key), $file.Value)
    }
    & (Join-Path $folder 'install.ps1') -Hub $Hub -AdminKey $AdminKey
} finally {
    Remove-Item $folder -Recurse -Force
    if ($original -ne $PSCommandPath) { Remove-Item -LiteralPath $PSCommandPath -Force }  # the copy
}
# Reached only when the install succeeded: after a failure the file stays, to be run again.
# PowerShell read the whole file before running it, so deleting it now is safe.
try {
    Remove-Item -LiteralPath $original -Force
    Write-Host "Done. The installer file deleted itself: $original"
} catch {
    Write-Warning "Done, but the installer file could not delete itself ($_). Delete it, it is of no more use: $original"
}
