# Sets up one Windows PC for meshless. Run as administrator (or SYSTEM). Safe to run again.
#   -Hub          the hub URL, e.g. https://hub.example.workers.dev
#   -DeviceId     this PC's id in the hub (enroll it first: POST /api/devices)
#   -DeviceToken  the token the hub returned when it was enrolled
#   -AdminKey     the operator's SSH public key (one line, "ssh-ed25519 AAAA... name"): the only
#                 key the SSH server inside meshless-pipe accepts
#   -VncPassword  the password VNC viewers sign in with (at most 8 characters)
#   -PipeExe      a local meshless-pipe.exe; without it the latest release is downloaded
param(
    [Parameter(Mandatory)] [string] $Hub,
    [Parameter(Mandatory)] [string] $DeviceId,
    [Parameter(Mandatory)] [string] $DeviceToken,
    [Parameter(Mandatory)] [string] $AdminKey,
    [Parameter(Mandatory)] [ValidateLength(6, 8)] [string] $VncPassword,
    [string] $PipeExe
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\lib.ps1"
. "$PSScriptRoot\pipe.ps1"
. "$PSScriptRoot\vnc.ps1"

Install-MeshlessVnc -VncPassword $VncPassword
Install-MeshlessPipe -Hub $Hub -DeviceId $DeviceId -DeviceToken $DeviceToken -AdminKey $AdminKey -PipeExe $PipeExe
Write-Host "meshless is set up on this PC as '$DeviceId'."
