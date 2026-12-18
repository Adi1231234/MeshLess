#Requires -RunAsAdministrator
# Sets up one Windows PC for MeshLess, or updates it. Run as administrator (or SYSTEM). Safe to
# run again: a value not given is kept from the PC's earlier install.
#   -Hub          the hub URL, e.g. https://hub.example.workers.dev
#   -DeviceId     this PC's id in the hub (enroll it first: POST /api/devices)
#   -DeviceToken  the token the hub returned when it was enrolled
#                 Without both (and none kept), the PC asks the hub to join once its service runs,
#                 and someone approves it on the site (docs/protocol.md, "Adding a PC by approval").
#   -AdminKey     an operator's SSH public key (one line, "ssh-ed25519 AAAA... name"), or from
#                 PowerShell several, added to the keys the SSH server inside MeshLess-pipe accepts
#   -Version      the release to install (a tag such as v0.8.4); without it the latest
#   -PipeExe      a local MeshLess-pipe.exe to install instead of a release
param(
    [string] $Hub,
    [string] $DeviceId,
    [string] $DeviceToken,
    [string[]] $AdminKey,
    [string] $Version,
    [string] $PipeExe
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\lib.ps1"
Assert-NativePowerShell
. "$PSScriptRoot\pipe.ps1"
. "$PSScriptRoot\service.ps1"
. "$PSScriptRoot\swap.ps1"
. "$PSScriptRoot\release.ps1"
. "$PSScriptRoot\sas.ps1"

Enable-SoftwareSasGeneration
Install-MeshLessPipe -Hub $Hub -DeviceId $DeviceId -DeviceToken $DeviceToken -AdminKey $AdminKey `
    -Version $Version -PipeExe $PipeExe
$id = (Read-PipeConfig).id
if ($id) { Write-Host "MeshLess is set up on this PC as '$id'." }
else { Write-Host 'MeshLess is set up on this PC, which now asks to join: approve it on the site.' }
