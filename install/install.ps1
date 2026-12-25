#Requires -RunAsAdministrator
# Sets up one Windows PC for MeshLess, or updates it. Run as administrator (or SYSTEM). Safe to
# run again: a value not given is kept from the PC's earlier install.
#   -Hub          the hub URL, e.g. https://hub.example.workers.dev. A PC the hub has not let in
#                 yet asks it to join once its service runs, and someone approves it on the site
#                 (docs/protocol.md, "Adding a PC by approval").
#   -AdminKey     an operator's SSH public key (one line, "ssh-ed25519 AAAA... name"), or from
#                 PowerShell several, added to the keys the SSH server inside MeshLess-pipe accepts
#   -Version      the release to install (a tag such as v0.8.4); without it the latest
#   -Sha256       the SHA-256 GitHub published for that release's MeshLess-pipe.exe, when the caller
#                 knows it: the install then does not ask GitHub's API
#   -PipeExe      a local MeshLess-pipe.exe to install instead of a release
param(
    [string] $Hub,
    [string[]] $AdminKey,
    [string] $Version,
    [string] $Sha256,
    [string] $PipeExe
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\lib.ps1"
Assert-NativePowerShell
. "$PSScriptRoot\pipe.ps1"
. "$PSScriptRoot\service.ps1"
. "$PSScriptRoot\swap.ps1"
. "$PSScriptRoot\watch.ps1"
. "$PSScriptRoot\release.ps1"
. "$PSScriptRoot\publisher.ps1"
. "$PSScriptRoot\trial.ps1"
. "$PSScriptRoot\undo.ps1"
. "$PSScriptRoot\sas.ps1"

Install-MeshLessPipe -Hub $Hub -AdminKey $AdminKey -Version $Version -Sha256 $Sha256 -PipeExe $PipeExe
$id = (Read-PipeConfig).id
if ($id) { Write-Host "MeshLess is set up on this PC as '$id'." }
else { Write-Host 'MeshLess is set up on this PC, which now asks to join: approve it on the site.' }
