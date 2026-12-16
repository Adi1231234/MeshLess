# Windows' own OpenSSH Server, reachable only from this PC (the pipe brings remote clients to it),
# only for the meshless account, and only with the operator's key.

$SshData = Join-Path $env:ProgramData 'ssh'
$Marker = '# meshless: begin'

function Install-SshCapability {
    $capability = Get-WindowsCapability -Online -Name 'OpenSSH.Server*'
    if ($capability.State -ne 'Installed') { Add-WindowsCapability -Online -Name $capability.Name | Out-Null }
}

# sshd keeps the first value it reads for most settings, so ours go first.
function Set-SshdConfig {
    $path = Join-Path $SshData 'sshd_config'
    $current = Get-Content -Raw $path
    if ($current.StartsWith($Marker)) { $current = $current.Substring($current.IndexOf('# meshless: end') + 15).TrimStart() }
    $ours = @(
        $Marker
        'ListenAddress 127.0.0.1'
        'PasswordAuthentication no'
        "AllowUsers $MeshlessUser"
        '# meshless: end'
    ) -join "`r`n"
    Set-PlainText $path "$ours`r`n$current"
}

# sshd ignores this file unless only SYSTEM and administrators may change it. An existing copy
# has its permissions set first: its owner may always do that, even when they lock everyone out.
function Set-AdminKey([string] $AdminKey) {
    $path = Join-Path $SshData 'administrators_authorized_keys'
    if (Test-Path $path) { Protect-AdminOnly $path }
    Set-PlainText $path "$($AdminKey.Trim())`r`n"
    Protect-AdminOnly $path
}

function Install-MeshlessSsh([string] $AdminKey) {
    Install-SshCapability
    Set-Service sshd -StartupType Automatic
    Start-Service sshd                      # the first start writes sshd_config and the host keys
    Set-SshdConfig
    Set-AdminKey $AdminKey
    Disable-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -ErrorAction SilentlyContinue
    Restart-Service sshd
}
