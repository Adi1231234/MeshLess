# The install scripts against a real Windows service whose program is a fake (FakePipe.cs): install,
# update, an update that does not work, uninstall. They change the machine they run on, so they run
# only in CI (.github/workflows/check.yml). The scripts themselves run in Windows PowerShell, as on
# a PC; the check of an update takes 25 s here. Each test goes on from the state the last one left:
# the service runs a good program.

BeforeAll {
    if (-not $env:CI) { throw 'These tests install and remove the MeshLess service: they run only in CI.' }
    $ErrorActionPreference = 'Stop'
    $install = Split-Path $PSScriptRoot
    foreach ($name in 'lib', 'pipe', 'service', 'swap') { . "$install\$name.ps1" }
    $env:FAKE_PIPE_REPORT = "$TestDrive\report.txt"

    foreach ($kind in 'GOOD', 'GOOD2', 'MUTE', 'CRASH', 'NOSTART') {
        & "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo "/define:$kind" "/out:$TestDrive\$kind.exe" /r:System.ServiceProcess.dll "$PSScriptRoot\FakePipe.cs"
        if ($LASTEXITCODE) { throw "FakePipe.cs did not compile as $kind" }
    }

    # Starts an update to a kind of program, as install.ps1 does it but with a short check.
    function Start-Update([string] $Kind) {
        $load = ('lib', 'pipe', 'service', 'swap' | ForEach-Object { ". '$install\$_.ps1'" }) -join '; '
        $command = "`$ErrorActionPreference = 'Stop'; $load; `$UpdateCheckSeconds = 25; Install-MeshLessPipe -PipeExe '$TestDrive\$Kind.exe'"
        $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($command))
        $process = Start-Process powershell.exe "-NoProfile -ExecutionPolicy Bypass -EncodedCommand $encoded" -PassThru -NoNewWindow
        [void]$process.Handle  # without it the exit code is lost
        $process
    }

    function Invoke-Update([string] $Kind) {
        $process = Start-Update $Kind
        $process.WaitForExit()
        $process.ExitCode
    }

    # Starts an update and kills its installer once the service runs the new program.
    function Start-AbandonedUpdate([string] $Kind) {
        $installer = Start-Update $Kind
        Wait-Until { $service = Get-PipeWin32Service; $service.Description -eq $Kind -and $service.State -eq 'Running' }
        $installer.Kill()
        (Get-PipeUpdateCheck).State | Should -Be 'Running'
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
}

Describe 'install scripts' {
    BeforeEach { if (Test-Path $UpdateLog) { Remove-Item $UpdateLog } }

    It 'installs the service' {
        powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$install\install.ps1" -Hub https://hub.example -PipeExe "$TestDrive\GOOD.exe"
        $LASTEXITCODE | Should -Be 0
        Assert-Running GOOD
    }

    It 'keeps an update that reaches the hub' {
        Invoke-Update GOOD2 | Should -Be 0
        Assert-Running GOOD2
        Get-Content $UpdateLog | Should -HaveCount 1
        Get-Content $UpdateLog | Should -BeLike '*The update was kept*'
    }

    It 'undoes an update to a program that <Name>' -ForEach @(
        @{ Name = 'does not start'; Kind = 'NOSTART'; Reason = 'did not take over' }
        @{ Name = 'never reaches the hub'; Kind = 'MUTE'; Reason = 'did not reach the hub' }
        @{ Name = 'crashes later'; Kind = 'CRASH'; Reason = 'crashed' }
    ) {
        Invoke-Update $Kind | Should -Not -Be 0
        Assert-Running GOOD2
        Get-Content $UpdateLog | Should -HaveCount 1
        Get-Content $UpdateLog | Should -BeLike "*$UpdateUndone*$Reason*"
    }

    It 'goes back once and stays there while the hub is down for both programs' {
        New-Item "$MeshLessData\hub-down" | Out-Null
        Invoke-Update GOOD | Should -Not -Be 0
        Assert-Running GOOD2
        $servicePid = (Get-PipeWin32Service).ProcessId
        Start-Sleep -Seconds 35  # longer than a check
        Assert-Running GOOD2
        (Get-PipeWin32Service).ProcessId | Should -Be $servicePid
        Get-Content $UpdateLog | Should -HaveCount 1
        Remove-Item "$MeshLessData\hub-down"
    }

    It 'undoes an update whose installer was killed' {
        Start-AbandonedUpdate MUTE
        Wait-Until { -not (Get-PipeUpdateCheck) }
        Assert-Running GOOD2
        Get-Content $UpdateLog | Should -BeLike "*$UpdateUndone*"
    }

    It 'takes the check up again after a restart of the PC' {
        Start-AbandonedUpdate MUTE
        $check = Get-PipeUpdateCheck
        $check.Triggers.CimClass.CimClassName | Should -Be 'MSFT_TaskBootTrigger'
        $check | Stop-ScheduledTask
        Wait-Until { (Get-PipeUpdateCheck).State -eq 'Ready' }
        $check | Start-ScheduledTask  # as Windows does when it starts
        Wait-Until { -not (Get-PipeUpdateCheck) }
        Assert-Running GOOD2
    }

    It 'uninstalls during the check of an update, and nothing comes back' {
        Start-AbandonedUpdate MUTE
        powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$PipeHome\uninstall.ps1"
        $LASTEXITCODE | Should -Be 0
        Start-Sleep -Seconds 30  # longer than the check
        Get-PipeWin32Service | Should -BeNullOrEmpty
        Get-PipeUpdateCheck | Should -BeNullOrEmpty
        $PipeHome, $MeshLessData | Where-Object { Test-Path $_ } | Should -BeNullOrEmpty
        $env:FAKE_PIPE_REPORT | Should -Exist
    }
}
