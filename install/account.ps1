# The local administrator account that SSH sessions run as. Its password is random and kept
# nowhere: it only ever signs in with the operator's key. It is hidden from the sign-in screen.

function New-RandomPassword {
    $bytes = [byte[]]::new(32)
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    [Convert]::ToBase64String($bytes) + 'aA1!'   # meets any complexity policy
}

function Install-MeshlessAccount {
    $password = ConvertTo-SecureString (New-RandomPassword) -AsPlainText -Force
    if (Get-LocalUser -Name $MeshlessUser -ErrorAction SilentlyContinue) {
        Set-LocalUser -Name $MeshlessUser -Password $password -PasswordNeverExpires $true
    } else {
        New-LocalUser -Name $MeshlessUser -Password $password -PasswordNeverExpires `
            -AccountNeverExpires -Description 'meshless remote administration' | Out-Null
    }
    $admins = Get-LocalGroup -SID $AdminsSid
    if (-not (Get-LocalGroupMember -Group $admins | Where-Object Name -like "*\$MeshlessUser")) {
        Add-LocalGroupMember -Group $admins -Member $MeshlessUser
    }
    $hidden = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon\SpecialAccounts\UserList'
    New-Item -Path $hidden -Force | Out-Null
    Set-ItemProperty -Path $hidden -Name $MeshlessUser -Value 0 -Type DWord
}
