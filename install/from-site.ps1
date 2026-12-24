# The end of the one-file installer the site hands out (worker/src/installer). The lines above it
# in that file set $Hub, $AdminKey (the operators' keys, an array) and $InstallFiles (this folder's
# scripts by name), and may set $PipeVersion and $PipeSha256, the release to install instead of the
# latest (docs/protocol.md). It asks for administrator rights, runs install.ps1 with those values, and
# deletes itself once the install succeeded; the PC then asks the hub to join (docs/protocol.md,
# "Adding a PC by approval"). The administrator's side is given where the file itself is. Nothing that
# side runs can be swapped by the person's other programs: it runs a copy from memory, once it is
# seen to be the one made here, and the scripts from a folder only administrators can change.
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
    # this one (measured in docs/findings.md): a file on M:\ is not there for it. So it reads a copy
    # in this user's own temporary folder, and is told the file's path, a mapped drive's by the
    # share's own name, to delete the file once the install succeeded.
    $copy = Join-Path ([IO.Path]::GetTempPath()) "MeshLess-setup-$PID.ps1"
    $bytes = [IO.File]::ReadAllBytes($PSCommandPath)
    [IO.File]::WriteAllBytes($copy, $bytes)
    $share = (Get-Item -LiteralPath $PSCommandPath).PSDrive.DisplayRoot
    $original = if ($share) { $share + $PSCommandPath.Substring(2) } else { $PSCommandPath }
    # Until the person says yes, any program of theirs can change the copy, but not this command
    # line: it carries the copy's SHA-256, and runs from memory the very bytes it checked. Joined to
    # one line, in double quotes, so: a semicolon after each statement, and single quotes only.
    $sha256 = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes))
    $runCopy = {
        param($Copy, $Sha256, $Original);
        trap { Read-Host ('MeshLess was not installed: ' + $_ + '. Press Enter to close'); exit 1 };
        $bytes = [IO.File]::ReadAllBytes($Copy);
        Remove-Item -LiteralPath $Copy;
        if ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes)) -ne $Sha256) {
            throw 'another program changed the installer';
        };
        & ([scriptblock]::Create([Text.Encoding]::UTF8.GetString($bytes).TrimStart([char]0xFEFF))) $Original;
    } -replace '\s*\n\s*', ' '
    $values = $copy, $sha256, $original | ForEach-Object { "'$([Management.Automation.Language.CodeGeneration]::EscapeSingleQuotedStringContent($_))'" }
    try { Start-Process powershell.exe -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -Command `"& {$runCopy} $values`"" }
    catch { Remove-Item -LiteralPath $copy; throw }  # the user said no to administrator rights
    exit
}
$original = if ($args) { $args[0] } else { $PSCommandPath }
# Not the temporary folder, which is the person's own: their programs could change a script in it
# between its writing and its running. Asked of Windows, as they can set the variable.
$folder = Join-Path ([Environment]::GetFolderPath('ProgramFiles')) "MeshLess-install-$PID"
New-Item -ItemType Directory -Force $folder | Out-Null
try {
    foreach ($file in $InstallFiles.GetEnumerator()) {
        [IO.File]::WriteAllText((Join-Path $folder $file.Key), $file.Value)
    }
    & (Join-Path $folder 'install.ps1') -Hub $Hub -AdminKey $AdminKey -Version $PipeVersion -Sha256 $PipeSha256
} finally {
    Remove-Item $folder -Recurse -Force
}
# Reached only when the install succeeded: after a failure the file stays, to be run again.
# PowerShell read the whole file before running it, so deleting it now is safe.
try {
    Remove-Item -LiteralPath $original -Force
    Write-Host "Done. The installer file deleted itself: $original"
} catch {
    Write-Warning "Done, but the installer file could not delete itself ($_). Delete it, it is of no more use: $original"
}
