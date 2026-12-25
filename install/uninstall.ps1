#Requires -RunAsAdministrator
# Removes MeshLess from one Windows PC: it removes the service, tells the hub, then deletes the
# program and its data (README.md). Not through a MeshLess command: the command would end with the
# service that runs it. The service itself starts the copy kept beside it when the site removes
# the PC. At the PC, in a terminal opened as administrator:
#   powershell -ExecutionPolicy Bypass -File "C:\Program Files\MeshLess\uninstall.ps1"
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\lib.ps1"
Assert-NativePowerShell
. "$PSScriptRoot\pipe.ps1"
. "$PSScriptRoot\service.ps1"
. "$PSScriptRoot\swap.ps1"
. "$PSScriptRoot\sas.ps1"

Uninstall-MeshLessPipe
Write-Host 'MeshLess is removed from this PC.'
