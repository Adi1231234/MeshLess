# Runs on a PC, started on its own by rollout.py: downloads the repo at -Ref and runs its
# install/install.ps1 with this PC's own settings, which also replaces the pipe with the latest
# release. Installing restarts the service that started this script, so it must not be a child
# of a command; rollout.py reads how it ended from the transcript, -Log.
param(
    [Parameter(Mandatory)] [string] $Repo,
    [Parameter(Mandatory)] [string] $Ref,
    [Parameter(Mandatory)] [string] $Log
)
$ErrorActionPreference = 'Stop'
Start-Transcript $Log -Force | Out-Null
$work = Join-Path ([IO.Path]::GetTempPath()) "MeshLess-update-$PID"
try {
    $cfg = Get-Content (Join-Path $env:ProgramData 'MeshLess\pipe.json') -Raw | ConvertFrom-Json
    New-Item -ItemType Directory -Force $work | Out-Null
    $zip = Join-Path $work 'repo.zip'
    curl.exe -fsSL -o $zip "https://codeload.github.com/$Repo/zip/$Ref"
    if ($LASTEXITCODE) { throw "downloading $Repo at $Ref failed (curl exit code $LASTEXITCODE)" }
    Expand-Archive $zip $work
    $install = Get-ChildItem $work -Directory | ForEach-Object { Join-Path $_.FullName 'install\install.ps1' }
    & $install -Hub $cfg.hub -DeviceId $cfg.id -DeviceToken $cfg.token -AdminKey $cfg.admin_keys[0]
} catch {
    Write-Output "failed: $_"
} finally {
    Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
    Stop-Transcript | Out-Null
}
