# A first install that fails leaves the PC as it was, and the uninstaller puts the Ctrl+Alt+Del policy
# back. On a real service with a fake program, as install.Tests.ps1; each test starts from a PC without
# MeshLess.

BeforeAll {
    if (-not $env:CI) { throw 'These tests install and remove the MeshLess service: they run only in CI.' }
    $ErrorActionPreference = 'Stop'
    . "$PSScriptRoot\helpers.ps1"
    $env:FAKE_PIPE_REPORT = "$TestDrive\report.txt"
    Build-FakePipe GOOD, GOOD2, NOSTART
    $script:sasAtStart = Get-SoftwareSasGeneration

    # Makes the policy's value what it is before an install: a number, or $null for none.
    function Reset-SasPolicy($Value) {
        Remove-ItemProperty $SasPolicy -Name SoftwareSASGeneration -ErrorAction Ignore
        if ($null -ne $Value) { Set-SoftwareSasGeneration $Value }
    }

    # Installs $Kind where Windows refuses to run it, as Smart App Control does, and answers the reason
    # it gave, after 'CHANGED' when the config was already written by then.
    function Install-Blocked([string] $Kind) {
        $change = @'
function Test-SmartAppControl { $true }
function Write-PipeConfig { [IO.File]::AppendAllText($out, 'CHANGED ') }
function Invoke-Checked { throw [Management.Automation.ApplicationFailedException]::new('blocked', [ComponentModel.Win32Exception]4551) }
'@
        $out = "$TestDrive\blocked.txt"
        Remove-Item $out -ErrorAction Ignore
        $process = Start-WithScript "`$out = '$out'; $change; try { Install-MeshLessPipe -Hub https://hub.example -PipeExe '$TestDrive\$Kind.exe' } catch { [IO.File]::AppendAllText(`$out, `$_) }"
        $process.WaitForExit(60000) | Should -BeTrue
        Get-Content $out -Raw
    }

    function Assert-NoFolder { $PipeHome, $MeshLessData | Where-Object { Test-Path $_ } | Should -BeNullOrEmpty }
}

Describe 'a first install' {
    BeforeEach { Clear-Install; Reset-SasPolicy $null }
    AfterAll { Clear-Install; Reset-SasPolicy $sasAtStart }

    It 'that fails leaves nothing, and the Ctrl+Alt+Del policy at "<Sas>"' -ForEach @(
        @{ Sas = $null }
        @{ Sas = 2 }
    ) {
        Reset-SasPolicy $Sas
        Invoke-FirstInstall NOSTART | Should -Not -Be 0
        Get-PipeWin32Service | Should -BeNullOrEmpty
        Assert-NoFolder
        Get-SoftwareSasGeneration | Should -Be $Sas
    }

    It 'of a program that Smart App Control blocks says so, before it changed anything' {
        Install-Blocked GOOD | Should -BeLike "Windows' Smart App Control blocks programs that are not signed.*not installed*"
        Assert-NoFolder
    }

    It 'that fails keeps the key and the program of an earlier one' {
        New-Item -ItemType Directory $PipeHome, $MeshLessData | Out-Null
        Set-Content "$MeshLessData\device_ed25519_key" 'the key'
        Set-Content $PipeConfig '{"hub": "https://hub.example", "id": "pc-1"}'
        Copy-Item "$TestDrive\GOOD2.exe" $PipeProgram
        Set-Content "$PipeHome\lib.ps1" '# An earlier release.'
        Invoke-FirstInstall NOSTART | Should -Not -Be 0
        Get-PipeWin32Service | Should -BeNullOrEmpty
        Get-Content "$MeshLessData\device_ed25519_key" | Should -Be 'the key'
        (Read-PipeConfig).id | Should -Be 'pc-1'
        (Get-FileHash $PipeProgram).Hash | Should -Be (Get-FileHash "$TestDrive\GOOD2.exe").Hash
        Get-Content "$PipeHome\lib.ps1" | Should -Be '# An earlier release.'
        (Get-ChildItem $PipeHome).Name | Sort-Object | Should -Be 'lib.ps1', 'MeshLess-pipe.exe'
    }

    It 'that worked is not touched by an update to a program that is blocked' {
        Install-First
        $servicePid = (Get-PipeWin32Service).ProcessId
        Install-Blocked GOOD2 | Should -BeLike "Windows' Smart App Control*"
        Assert-Running GOOD
        (Get-PipeWin32Service).ProcessId | Should -Be $servicePid
    }
}

Describe 'the Ctrl+Alt+Del policy' {
    BeforeEach { Clear-Install }
    AfterAll { Clear-Install; Reset-SasPolicy $sasAtStart }

    It 'goes from "<Before>" to <Installed>, and after the uninstall is "<After>"' -ForEach @(
        @{ Before = $null; Installed = 1; Changed = $null; After = $null }
        @{ Before = 0; Installed = 1; Changed = $null; After = 0 }
        @{ Before = 2; Installed = 3; Changed = $null; After = 2 }
        @{ Before = 3; Installed = 3; Changed = $null; After = 3 }
        @{ Before = $null; Installed = 1; Changed = 3; After = 3 }
    ) {
        Reset-SasPolicy $Before
        Install-First
        Get-SoftwareSasGeneration | Should -Be $Installed
        if ($Changed) { Set-SoftwareSasGeneration $Changed }
        Invoke-Uninstall | Should -Be 0
        Assert-Removed
        Get-SoftwareSasGeneration | Should -Be $After
    }
}
