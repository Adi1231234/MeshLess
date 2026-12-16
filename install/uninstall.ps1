# Removes MeshLess from one Windows PC: the service, its program and its data. Run as
# administrator (or SYSTEM), but not through MeshLess itself: the command would end with the
# service that runs it. Then remove the PC from the hub: DELETE /api/devices?id=<id>.
# The Ctrl+Alt+Del policy the installer turned on is left as it is, since other programs on the PC
# may rely on it too.
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\lib.ps1"
. "$PSScriptRoot\pipe.ps1"

Uninstall-MeshlessPipe
Write-Host 'MeshLess is removed from this PC.'
