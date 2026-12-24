# Runs on a PC, started on its own by rollout.py: downloads the repo at -Ref and runs its
# install/install.ps1, which keeps the PC's own settings and installs the pipe release -Version,
# whose program has the SHA-256 -Sha256, when GitHub published one.
# Installing restarts the service that started this script, so it must not be a child of a
# command. How it ended goes to the file -Result: "ok", or "failed: " and the reason. It works in a
# folder beside itself, in MeshLess's data folder (rollout.py), which only administrators can write.
param(
    [Parameter(Mandatory)] [string] $Repo,
    [Parameter(Mandatory)] [string] $Ref,
    [Parameter(Mandatory)] [string] $Version,
    [string] $Sha256,
    [Parameter(Mandatory)] [string] $Result
)
$ErrorActionPreference = 'Stop'
$work = Join-Path $PSScriptRoot "update-$PID"
try {
    New-Item -ItemType Directory -Force $work | Out-Null
    $zip = Join-Path $work 'repo.zip'
    curl.exe -fsSL -o $zip "https://codeload.github.com/$Repo/zip/$Ref"
    if ($LASTEXITCODE) { throw "downloading $Repo at $Ref failed (curl exit code $LASTEXITCODE)" }
    Expand-Archive $zip $work
    $install = Get-ChildItem $work -Directory | ForEach-Object { Join-Path $_.FullName 'install\install.ps1' }
    $release = @{ Version = $Version }
    # The scripts of an older -Ref take no SHA-256: they ask GitHub's API for it themselves.
    if ($Sha256 -and (Get-Command $install).Parameters.ContainsKey('Sha256')) { $release.Sha256 = $Sha256 }
    & $install @release
    Set-Content $Result 'ok'
} catch {
    Set-Content $Result "failed: $_"
} finally {
    Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
}
