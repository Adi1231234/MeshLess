# What the tests that install a service do over and over: build the fake programs in $TestDrive, start
# updates to them with the scripts in $install, wait, and look at what the service runs.

$install = Split-Path $PSScriptRoot
$parts = 'lib', 'pipe', 'service', 'swap', 'watch', 'trial', 'undo', 'sas'
foreach ($name in $parts) { . "$install\$name.ps1" }

function Build-FakePipe([string[]] $Kinds) {
    foreach ($kind in $Kinds) {
        & "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo "/define:$kind" "/out:$TestDrive\$kind.exe" /r:System.ServiceProcess.dll "$PSScriptRoot\FakePipe.cs"
        if ($LASTEXITCODE) { throw "FakePipe.cs did not compile as $kind" }
    }
}

# Runs install.ps1 as for the first install on a PC, and answers its exit code.
function Invoke-FirstInstall([string] $Kind) {
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$install\install.ps1" -Hub https://hub.example -PipeExe "$TestDrive\$Kind.exe" | Out-Host
    $LASTEXITCODE
}

function Install-First { Invoke-FirstInstall GOOD | Should -Be 0 }

# Starts Windows PowerShell on $Command, with the install scripts loaded.
function Start-WithScript([string] $Command) {
    $load = ($parts | ForEach-Object { ". '$install\$_.ps1'" }) -join '; '
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("`$ErrorActionPreference = 'Stop'; $load; $Command"))
    $process = Start-Process powershell.exe "-NoProfile -ExecutionPolicy Bypass -EncodedCommand $encoded" -PassThru -NoNewWindow
    [void]$process.Handle  # without it the exit code is lost
    $process
}

# Starts an update to a kind of program, as install.ps1 does it but with a short check. $Change is
# PowerShell run first, to put a function in the place of another.
function Start-Update([string] $Kind, [string] $Change) {
    Start-WithScript "`$UpdateCheckSeconds = 25; $Change; Install-MeshLessPipe -PipeExe '$TestDrive\$Kind.exe'"
}

# An update from start to end. The event that tells its installer the check has ended must reach it:
# without that the installer would wait 25 + 90 s.
function Invoke-Update([string] $Kind, [string] $Change) {
    $process = Start-Update $Kind $Change
    $process.WaitForExit(90000) | Should -BeTrue
    $process.ExitCode
}

# Starts an update and kills its installer once it waits for the check. That the service runs the new
# program is not enough: Windows may have started it, and the installer is about to stop it.
function Start-AbandonedUpdate([string] $Kind) {
    $installer = Start-Update $Kind
    (Wait-InstallerWait).Dispose()
    $installer.Kill()
    (Get-PipeUpdateCheck).State | Should -Be 'Running'
}

# Ends the task as a restart of the PC does, and answers it, for Start-ScheduledTask to start it again
# as Windows does when it starts.
function Stop-UpdateCheck {
    $check = Get-PipeUpdateCheck
    $check | Stop-ScheduledTask
    Wait-Until { (Get-PipeUpdateCheck).State -eq 'Ready' }
    $check
}

# Starts an update and answers its installer and the event it waits for, once it waits.
function Start-WaitingUpdate([string] $Kind) {
    $installer = Start-Update $Kind
    $ended = Wait-InstallerWait
    Start-Sleep -Seconds 5  # it makes the event, then sees to it that the check runs, then waits
    $installer, $ended
}

# Waits until an update's installer has made the event it waits for, its service started, and answers it.
function Wait-InstallerWait {
    $ended = $null
    Wait-Until {
        $check = Get-PipeUpdateCheck
        $check -and [Threading.EventWaitHandle]::TryOpenExisting("Global\$($check.Description)", [ref] $ended)
    }
    $ended
}

function Wait-Until([scriptblock] $Condition, [int] $Seconds = 60) {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    while (-not (& $Condition)) {
        if ($clock.Elapsed.TotalSeconds -gt $Seconds) { throw "Not within $Seconds s: $Condition" }
        Start-Sleep -Milliseconds 500
    }
}

function Get-PipeWin32Service { Get-CimInstance Win32_Service -Filter "Name = '$PipeService'" }

# The service runs this kind of program, with its registration, and nothing of an update is left.
function Assert-Running([string] $Kind) {
    $service = Get-PipeWin32Service
    $service.State | Should -Be 'Running'
    $service.Description | Should -Be $Kind
    (Get-FileHash $PipeProgram).Hash | Should -Be (Get-FileHash "$TestDrive\$Kind.exe").Hash
    (Get-ChildItem $PipeHome | Where-Object Name -NotLike '*.ps1').Name | Should -Be 'MeshLess-pipe.exe'
    Get-PipeUpdateCheck | Should -BeNullOrEmpty
}

# Runs the uninstaller kept beside the program, as the service does, and answers its exit code.
function Invoke-Uninstall {
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$PipeHome\uninstall.ps1" | Out-Host
    $LASTEXITCODE
}

# Takes everything out, whatever a test left and however broken.
function Clear-Install {
    Get-PipeUpdateCheck | ForEach-Object { $_ | Stop-ScheduledTask; $_ | Unregister-ScheduledTask -Confirm:$false }
    $service = Get-PipeWin32Service
    if ($service) {
        sc.exe delete $PipeService | Out-Host
        if ($service.ProcessId) { Stop-Process -Id $service.ProcessId -Force }
    }
    Wait-Until {
        Get-Item $PipeHome, $MeshLessData -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
        -not (Get-PipeWin32Service) -and -not (Test-Path $PipeHome) -and -not (Test-Path $MeshLessData)
    }
}

# Nothing of MeshLess is left, and the hub was told.
function Assert-Removed {
    Get-PipeWin32Service | Should -BeNullOrEmpty
    Get-PipeUpdateCheck | Should -BeNullOrEmpty
    $PipeHome, $MeshLessData | Where-Object { Test-Path $_ } | Should -BeNullOrEmpty
    $env:FAKE_PIPE_REPORT | Should -Exist
}
