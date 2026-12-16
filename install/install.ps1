# Sets up one Windows PC for MeshLess. Run as administrator (or SYSTEM). Safe to run again.
#   -Hub          the hub URL, e.g. https://hub.example.workers.dev
#   -DeviceId     this PC's id in the hub (enroll it first: POST /api/devices)
#   -DeviceToken  the token the hub returned when it was enrolled
#   -AdminKey     the operator's SSH public key (one line, "ssh-ed25519 AAAA... name"): the only
#                 key the SSH server inside MeshLess-pipe accepts
#   -PipeExe      a local MeshLess-pipe.exe; without it the latest release is downloaded
param(
    [Parameter(Mandatory)] [string] $Hub,
    [Parameter(Mandatory)] [string] $DeviceId,
    [Parameter(Mandatory)] [string] $DeviceToken,
    [Parameter(Mandatory)] [string] $AdminKey,
    [string] $PipeExe
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\lib.ps1"
. "$PSScriptRoot\pipe.ps1"
. "$PSScriptRoot\sas.ps1"

Enable-ServiceSas
Install-MeshLessPipe -Hub $Hub -DeviceId $DeviceId -DeviceToken $DeviceToken -AdminKey $AdminKey -PipeExe $PipeExe
Write-Host "MeshLess is set up on this PC as '$DeviceId'."
