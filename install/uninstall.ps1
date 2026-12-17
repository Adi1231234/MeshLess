# Removes MeshLess from one Windows PC: the service, its program and its data. Run as
# administrator (or SYSTEM), but not through a MeshLess command: the command would end with the
# service that runs it. The service itself starts the copy installed beside it when the site
# removes the PC. It tells the hub first, so the site shows the PC as uninstalled (with the time)
# until someone removes it from the list there.
# The Ctrl+Alt+Del policy the installer turned on is left as it is, since other programs on the PC
# may rely on it too.
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\lib.ps1"
. "$PSScriptRoot\pipe.ps1"

Uninstall-MeshLessPipe
Write-Host 'MeshLess is removed from this PC.'
