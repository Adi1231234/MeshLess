# What install.Tests.ps1 does over and over: start updates to the fake programs in $TestDrive with the
# scripts in $install, wait, and look at what the service runs.

# The first install on a PC.
function Install-First {
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$install\install.ps1" -Hub https://hub.example -PipeExe "$TestDrive\GOOD.exe" | Out-Host
    $LASTEXITCODE | Should -Be 0
}

# Starts an update to a kind of program, as install.ps1 does it but with a short check.
function Start-Update([string] $Kind) {
    $load = ('lib', 'pipe', 'service', 'swap', 'watch' | ForEach-Object { ". '$install\$_.ps1'" }) -join '; '
    $command = "`$ErrorActionPreference = 'Stop'; $load; `$UpdateCheckSeconds = 25; Install-MeshLessPipe -PipeExe '$TestDrive\$Kind.exe'"
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($command))
    $process = Start-Process powershell.exe "-NoProfile -ExecutionPolicy Bypass -EncodedCommand $encoded" -PassThru -NoNewWindow
    [void]$process.Handle  # without it the exit code is lost
    $process
}

# An update from start to end. The event that tells its installer the check has ended must reach it:
# without that the installer would wait 25 + 90 s.
function Invoke-Update([string] $Kind) {
    $process = Start-Update $Kind
    $process.WaitForExit(90000) | Should -BeTrue
    $process.ExitCode
}

# Starts an update and kills its installer once the service runs the new program.
function Start-AbandonedUpdate([string] $Kind) {
    $installer = Start-Update $Kind
    Wait-Until { $service = Get-PipeWin32Service; $service.Description -eq $Kind -and $service.State -eq 'Running' }
    $installer.Kill()
    (Get-PipeUpdateCheck).State | Should -Be 'Running'
}

# Starts an update and answers its installer and the event it waits for, once it waits.
function Start-WaitingUpdate([string] $Kind) {
    $installer = Start-Update $Kind
    $ended = $null
    Wait-Until {
        $check = Get-PipeUpdateCheck
        $check -and [Threading.EventWaitHandle]::TryOpenExisting("Global\$($check.Description)", [ref] $ended)
    }
    Start-Sleep -Seconds 5  # it makes the event, then sees to it that the check runs, then waits
    $installer, $ended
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
    Get-ChildItem $PipeHome -Filter '*.old' | Should -BeNullOrEmpty
    Get-PipeUpdateCheck | Should -BeNullOrEmpty
}

# Runs the uninstaller kept beside the program, as the service does, and answers its exit code.
function Invoke-Uninstall {
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$PipeHome\uninstall.ps1" | Out-Host
    $LASTEXITCODE
}

# Nothing of MeshLess is left, and the hub was told.
function Assert-Removed {
    Get-PipeWin32Service | Should -BeNullOrEmpty
    Get-PipeUpdateCheck | Should -BeNullOrEmpty
    $PipeHome, $MeshLessData | Where-Object { Test-Path $_ } | Should -BeNullOrEmpty
    $env:FAKE_PIPE_REPORT | Should -Exist
}
