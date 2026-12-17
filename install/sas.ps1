# Lets a service press Ctrl+Alt+Del (Windows' SendSAS), so the screen can open the sign-in box on
# the lock screen. The policy's value is a set of bits: 1 is services, 2 is ease-of-access apps.
# This adds the services bit and keeps whatever else was allowed.

$SasPolicy = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'

function Enable-SoftwareSasGeneration {
    $current = (Get-ItemProperty $SasPolicy -ErrorAction SilentlyContinue).SoftwareSASGeneration
    $value = [int]$current -bor 1
    if ($value -ne $current) {
        New-ItemProperty $SasPolicy -Name SoftwareSASGeneration -PropertyType DWord -Value $value -Force | Out-Null
    }
}
