# TightVNC Server as a SYSTEM service, so it can reach the sign-in and UAC screens, reachable only from
# this PC: the pipe brings remote viewers to it. Its own MSI takes every setting, so no config
# file is written here. VNC passwords are at most 8 characters.

$VncMsi = 'https://www.tightvnc.com/download/2.8.91/tightvnc-2.8.91-gpl-setup-64bit.msi'

function Install-MeshlessVnc([string] $VncPassword) {
    if (Get-Service tvnserver -ErrorAction SilentlyContinue) { return }  # set up by an earlier run
    $msi = Join-Path $env:TEMP 'meshless-tightvnc.msi'
    Invoke-Checked curl.exe @('-fsSL', '-o', $msi, $VncMsi)
    $settings = @{
        USEVNCAUTHENTICATION = 1; PASSWORD = $VncPassword
        USECONTROLAUTHENTICATION = 1; CONTROLPASSWORD = $VncPassword
        ALLOWLOOPBACK = 1; LOOPBACKONLY = 1     # only this PC, that is the pipe, may connect
        ACCEPTHTTPCONNECTIONS = 0                # else its Java viewer page listens on 5800, on every address
        RUNCONTROLINTERFACE = 0                  # no tray icon
        REMOVEWALLPAPER = 0
    }
    $properties = foreach ($name in $settings.Keys) { "SET_$name=1"; "VALUE_OF_$name=$($settings[$name])" }
    $arguments = @('/i', $msi, '/quiet', '/norestart', 'ADDLOCAL=Server', 'SERVER_REGISTER_AS_SERVICE=1',
        'SERVER_ADD_FIREWALL_EXCEPTION=0', 'SERVER_ALLOW_SAS=1') + $properties
    $install = Start-Process msiexec.exe -ArgumentList $arguments -Wait -PassThru
    Remove-Item $msi -ErrorAction SilentlyContinue
    if ($install.ExitCode) { throw "the TightVNC install failed with exit code $($install.ExitCode)" }
}
