# The program and the scripts beside it are one set: an update replaces the whole set or, however it
# ends, leaves the whole earlier one. On a real service with a fake program, as install.Tests.ps1, but
# each test starts from a new install of GOOD whose scripts differ from this release's.

BeforeAll {
    if (-not $env:CI) { throw 'These tests install and remove the MeshLess service: they run only in CI.' }
    $ErrorActionPreference = 'Stop'
    . "$PSScriptRoot\helpers.ps1"
    Build-FakePipe GOOD, GOOD2, MUTE, NOSTART

    # The scripts at these paths, by name and content.
    function Get-ScriptSet([string[]] $Path) {
        (Get-FileHash $Path | ForEach-Object { "$(Split-Path $_.Path -Leaf) $($_.Hash)" } | Sort-Object) -join "`n"
    }

    # GOOD runs, and nothing of the update is left, neither beside it nor in its scripts.
    function Assert-EarlierSet {
        Assert-Running GOOD
        Get-ScriptSet "$PipeHome\*.ps1" | Should -Be $earlier
    }
}

Describe 'the program and its scripts' {
    BeforeEach {
        Clear-Install
        Install-First
        Get-ChildItem "$PipeHome\*.ps1" | Add-Content -Value '# An earlier release.'
        Set-Content "$PipeHome\dropped.ps1" '# A script this release no longer has.'
        $script:earlier = Get-ScriptSet "$PipeHome\*.ps1"
    }
    AfterAll { Clear-Install }

    It 'are all replaced by an update that is kept' {
        Invoke-Update GOOD2 | Should -Be 0
        Assert-Running GOOD2
        Get-ScriptSet "$PipeHome\*.ps1" | Should -Be (Get-ScriptSet ($KeptFiles | ForEach-Object { "$install\$_" }))
    }

    It 'are the earlier ones after an update to a program that <Name>' -ForEach @(
        @{ Name = 'does not start'; Kind = 'NOSTART' }
        @{ Name = 'never reaches the hub'; Kind = 'MUTE' }
    ) {
        Invoke-Update $Kind | Should -Not -Be 0
        Assert-EarlierSet
    }

    It 'are the earlier ones when <File> is held open' -ForEach @(
        @{ File = 'MeshLess-pipe.exe' }
        @{ File = 'pipe.ps1' }
    ) {
        $holder = [IO.File]::Open("$PipeHome\$File", 'Open', 'Read', 'Read')
        try { Invoke-Update GOOD2 | Should -Not -Be 0 } finally { $holder.Dispose() }
        Assert-EarlierSet
    }

    It 'are the earlier ones when the installer dies <When>' -ForEach @(
        @{ When = 'before it puts the program aside'; Change = 'function Move-Item { Stop-Process -Id $PID -Force }' }
        @{ When = 'once the program is put aside'; Change = 'function Move-Item { Microsoft.PowerShell.Management\Move-Item @args; Stop-Process -Id $PID -Force }' }
        @{ When = 'while it replaces the scripts'; Change = 'function Copy-Item { Microsoft.PowerShell.Management\Copy-Item @args; if ($args -contains $PipeHome) { Stop-Process -Id $PID -Force } }' }
        @{ When = 'once the new program is in place'; Change = 'function Invoke-Checked { Stop-Process -Id $PID -Force }' }
    ) {
        (Start-Update GOOD2 $Change).WaitForExit(60000) | Should -BeTrue
        Wait-Until { -not (Get-PipeUpdateCheck) }
        Assert-EarlierSet
    }

    # As swap.ps1 leaves it when the PC loses power between two moves, though the new program was well.
    It 'are the earlier ones when going back to them was cut short' {
        Start-AbandonedUpdate GOOD2
        $check = Get-PipeUpdateCheck
        $check | Stop-ScheduledTask
        Wait-Until { (Get-PipeUpdateCheck).State -eq 'Ready' }
        Stop-PipeService
        Remove-Item $PipeProgram
        Set-Content "$PipeHome\lib.ps1" 'throw "half a script"'
        Remove-Item "$PipeHome\uninstall.ps1"
        $check | Start-ScheduledTask  # as Windows does when it starts
        Wait-Until { -not (Get-PipeUpdateCheck) }
        Assert-EarlierSet
    }
}
