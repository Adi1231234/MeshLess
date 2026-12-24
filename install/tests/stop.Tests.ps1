# Stopping the service while Windows starts it (docs/findings.md, "Installing and removing"): the
# restart Windows queued for a crash comes 5 s after it, even when the service was started and stopped
# by hand since. On a real service with a fake program, as install.Tests.ps1; the part under test runs in
# Windows PowerShell, as on a PC.

BeforeAll {
    if (-not $env:CI) { throw 'These tests install and remove the MeshLess service: they run only in CI.' }
    $ErrorActionPreference = 'Stop'
    . "$PSScriptRoot\helpers.ps1"
    Build-FakePipe GOOD, GOOD2

    # A function for the script under test: it ends the service's program as a crash does, notes when
    # Windows will start it again, and starts it by hand meanwhile.
    function Get-CrashFunction {
        @'
function Invoke-Crash {
    $program = Get-Process -Id (Get-CimInstance Win32_Service -Filter "Name = '$PipeService'").ProcessId
    $program.Kill()
    $program.WaitForExit()
    $global:restartDue = [DateTime]::UtcNow.AddSeconds(5)
    Start-Service $PipeService
}

'@
    }
}

Describe 'stopping the service' {
    BeforeEach {
        Clear-Install
        Install-First
    }
    AfterAll { Clear-Install }

    # Stop-Service looks every 250 ms, and the program takes 0.1 s to stop: stopped 0.2 s before Windows
    # starts it again, it is stopped only between two looks. The rounds make up for a busy runner.
    It 'succeeds though Windows starts it again the moment it stopped' {
        $process = Start-WithScript ((Get-CrashFunction) + @'
function Stop-Service {
    while ([DateTime]::UtcNow -lt $restartDue.AddMilliseconds(-200)) { [Threading.Thread]::Sleep(1) }
    Microsoft.PowerShell.Management\Stop-Service @args
}
$hits = 0
foreach ($round in 1..3) {
    Invoke-Crash
    Stop-PipeService
    if ((Get-Service $PipeService).Status -eq 'Running') { $hits++ } else { Start-Service $PipeService }
}
Write-Host "Windows started the service again in $hits of 3 rounds."
if (-not $hits) { exit 9 }
'@)
        $process.WaitForExit(90000) | Should -BeTrue
        $process.ExitCode | Should -Be 0
    }

    It 'waits for a start to end, since Windows refuses a stop until then' {
        Stop-Service $PipeService
        New-Item "$MeshLessData\slow-start" | Out-Null
        $process = Start-WithScript @'
(Get-Service $PipeService).Start()
if ((Get-Service $PipeService).Status -ne 'StartPending') { exit 9 }
Stop-PipeService
'@
        $process.WaitForExit(60000) | Should -BeTrue
        $process.ExitCode | Should -Be 0
        (Get-Service $PipeService).Status | Should -Be 'Stopped'
    }

    It 'lets an update take over though Windows starts the earlier program again meanwhile' {
        Invoke-Update GOOD2 ((Get-CrashFunction) + @'
$move = ${function:Move-PipeSet}
function Move-PipeSet {
    (Get-Service $PipeService).WaitForStatus('Running', '00:00:10')
    & $move @args
}
Invoke-Crash
'@) | Should -Be 0
        (Select-String ' started ' $PipeLog)[-1].Line | Should -BeLike '* started GOOD2'
        Assert-Running GOOD2
    }
}
