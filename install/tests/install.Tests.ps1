# The install scripts against a real Windows service whose program is a fake (FakePipe.cs): install,
# update, an update that does not work, uninstall. They change the machine they run on, so they run
# only in CI (.github/workflows/check.yml). The scripts themselves run in Windows PowerShell, as on
# a PC; the check of an update takes 25 s here. Each test goes on from the state the last one left:
# the service runs a good program.

BeforeAll {
    if (-not $env:CI) { throw 'These tests install and remove the MeshLess service: they run only in CI.' }
    $ErrorActionPreference = 'Stop'
    . "$PSScriptRoot\helpers.ps1"
    $env:FAKE_PIPE_REPORT = "$TestDrive\report.txt"
    Build-FakePipe GOOD, GOOD2, MUTE, CRASH, CRASHGONE, NOSTART
}

Describe 'install scripts' {
    BeforeEach { Remove-Item "$MeshLessData\*" -Include update.log, crashed -ErrorAction Ignore }

    It 'installs the service' {
        Install-First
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
        $check = Stop-UpdateCheck
        $check.Triggers.CimClass.CimClassName | Should -Be 'MSFT_TaskBootTrigger'
        $check | Start-ScheduledTask
        Wait-Until { -not (Get-PipeUpdateCheck) }
        Assert-Running GOOD2
    }

    It 'undoes an update to a program that reached the hub, and since a restart of the PC <Name>' -ForEach @(
        @{ Name = 'crashes each time it starts'; Kind = 'CRASH' }
        @{ Name = 'ends before it answers Windows'; Kind = 'CRASHGONE' }
    ) {
        Start-AbandonedUpdate $Kind
        $check = Stop-UpdateCheck
        Wait-Until { Test-Path "$MeshLessData/crashed" }
        Start-Sleep -Seconds 10  # Windows starts a crashed service again after 5 s
        Get-PipeWin32Service | Select-Object State, ExitCode | Out-Host
        $check | Start-ScheduledTask
        Wait-Until { -not (Get-PipeUpdateCheck) }
        Assert-Running GOOD2
        Get-Content $UpdateLog | Should -BeLike "*$UpdateUndone*crashed*"
    }

    It 'fails when the check never tells its end, and Windows takes the check up as it starts' {
        $installer, $ended = Start-WaitingUpdate MUTE
        Get-PipeUpdateCheck | Stop-ScheduledTask
        $installer.WaitForExit(60000) | Should -BeFalse  # it waits up to 25 + 90 s
        $installer.WaitForExit(90000) | Should -BeTrue
        $installer.ExitCode | Should -Not -Be 0
        $ended.WaitOne(0) | Should -BeFalse
        $UpdateLog | Should -Not -Exist
        Get-PipeUpdateCheck | Start-ScheduledTask  # as Windows does when it starts
        $ended.WaitOne(60000) | Should -BeTrue
        Assert-Running GOOD2
    }

    It 'does not take the event for a verdict' {
        $installer, $ended = Start-WaitingUpdate MUTE
        [void]$ended.Set()
        $installer.WaitForExit(15000) | Should -BeTrue
        $installer.ExitCode | Should -Not -Be 0
        Get-PipeUpdateCheck | Should -Not -BeNullOrEmpty
        Wait-Until { -not (Get-PipeUpdateCheck) }
        Assert-Running GOOD2
    }

    It 'changes nothing and tells the hub nothing when Windows refuses to delete the service' {
        $rights = "$(sc.exe sdshow $PipeService)".Trim()
        sc.exe sdset $PipeService 'D:(A;;CCDCLCSWRPWPDTLOCRRCWDWO;;;BA)'  # all but SD, to delete
        $code = Invoke-Uninstall
        sc.exe sdset $PipeService $rights
        $code | Should -Not -Be 0
        $env:FAKE_PIPE_REPORT | Should -Not -Exist
        Assert-Running GOOD2
    }

    It 'uninstalls during the check of an update, and nothing comes back' {
        Start-AbandonedUpdate MUTE
        Invoke-Uninstall | Should -Be 0
        Start-Sleep -Seconds 30  # longer than the check
        Assert-Removed
    }

    It 'keeps a service that will not stop, the hub untold, and a second run finishes' {
        if (Test-Path $env:FAKE_PIPE_REPORT) { Remove-Item $env:FAKE_PIPE_REPORT }
        Install-First
        sc.exe sdset $PipeService 'D:(A;;CCDCLCSWRPDTLOCRSDRCWDWO;;;BA)'  # all but WP, to stop
        Invoke-Uninstall | Should -Not -Be 0
        $env:FAKE_PIPE_REPORT | Should -Not -Exist
        Assert-Running GOOD
        Stop-Process -Id (Get-PipeWin32Service).ProcessId -Force  # as a restart of the PC ends it
        Wait-Until { -not (Get-PipeWin32Service) }
        Invoke-Uninstall | Should -Be 0
        Assert-Removed
    }
}
