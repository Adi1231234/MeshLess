# Lets a service press Ctrl+Alt+Del (Windows' SendSAS), so the screen can open the sign-in box on
# the lock screen. The policy's value is a set of bits: 1 is services, 2 is ease-of-access apps.
# This adds the services bit and keeps whatever else was allowed. The value from before is kept in a
# file (empty when there was none), for the uninstaller to put back.

$SasPolicy = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
$SasBefore = Join-Path $MeshLessData 'sas-before.txt'

function Get-SoftwareSasGeneration {
    (Get-ItemProperty $SasPolicy -ErrorAction SilentlyContinue).SoftwareSASGeneration
}

function Set-SoftwareSasGeneration([int] $Value) {
    New-ItemProperty $SasPolicy -Name SoftwareSASGeneration -PropertyType DWord -Value $Value -Force | Out-Null
}

function Enable-SoftwareSasGeneration {
    $current = Get-SoftwareSasGeneration
    $value = [int]$current -bor 1
    if ($value -eq $current) { return }
    Set-PlainText $SasBefore "$current"
    Set-SoftwareSasGeneration $value
}

# Leaves the value alone when it is not the one set here: someone has changed it since. Up to v0.8.22
# the installer kept no file, so what the value was is not known and it stays.
function Restore-SoftwareSasGeneration {
    if (-not (Test-Path -LiteralPath $SasBefore)) { return }
    $before = [IO.File]::ReadAllText($SasBefore)
    if ((Get-SoftwareSasGeneration) -ne ([int]$before -bor 1)) { return }
    if ($before) { Set-SoftwareSasGeneration $before }
    else { Remove-ItemProperty $SasPolicy -Name SoftwareSASGeneration }
}
