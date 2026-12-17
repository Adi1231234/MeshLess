#Requires -RunAsAdministrator
# Removes MeshLess from one Windows PC: it tells the hub, then removes the service, its program
# and its data (README.md). Not through a MeshLess command: the command would end with the
# service that runs it. The service itself starts the copy kept beside it when the site removes
# the PC.
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\lib.ps1"
. "$PSScriptRoot\pipe.ps1"

Uninstall-MeshLessPipe
Write-Host 'MeshLess is removed from this PC.'
