# The one-file installer from the site (from-site.ps1), up to the install scripts, which are stand-ins
# here. The person is an ordinary user made for these tests; what the installer asks Windows to run
# as administrator is caught, so a test can act as that user before the "yes" and while it runs.
# The administrator's side has the same temporary folder, as it has when the person's own account is
# an administrator. They add a Windows user, so they run only in CI.

BeforeAll {
    if (-not $env:CI) { throw 'These tests add a Windows user: they run only in CI.' }
    $ErrorActionPreference = 'Stop'
    . "$PSScriptRoot\helpers.ps1"
    $script:fromSite = Get-Content "$PSScriptRoot\..\from-site.ps1" -Raw
    $script:user = 'meshless-test'
    $password = "aA1!$([guid]::NewGuid().ToString('N').Substring(0, 10))"  # net user asks about more than 14
    net.exe user $user $password /add
    if ($LASTEXITCODE) { throw 'The test user could not be made.' }
    $script:person = [pscredential]::new($user, [Net.NetworkCredential]::new('', $password).SecurePassword)

    # Runs a command in Windows PowerShell as the person, to its end.
    function Invoke-AsPerson([string] $Command) {
        $quoted = $env:TEST_DESK -replace "'", "''"
        $all = "`$env:TMP = `$env:TEMP = `$env:TEST_DESK = '$quoted'; `$env:PSModulePath = `"`$PSHOME\Modules`"; $Command"
        $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($all))
        Start-Process powershell.exe "-NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand $encoded" -Credential $person -WorkingDirectory $env:TEST_DESK -Wait
    }

    # The person starts the installer, then the administrator's side of it starts; between the two
    # the person's $Meanwhile runs. Answers the administrator's process, whose Enter is given to it.
    function Start-Installer([string] $Meanwhile) {
        Invoke-AsPerson '& "$env:TEST_DESK\MeshLess-setup.ps1"'
        $asked = (Get-Content "$env:TEST_DESK\asked.txt" -Raw).Trim()
        if ($Meanwhile) { Invoke-AsPerson $Meanwhile }
        Set-Content "$env:TEST_DESK\enter.txt" ''
        $process = Start-Process powershell.exe $asked -RedirectStandardInput "$env:TEST_DESK\enter.txt" -PassThru -NoNewWindow
        [void]$process.Handle  # without it the exit code is lost
        $process
    }

    function Wait-Installer($Process) {
        New-Item "$env:TEST_DESK\go.txt" | Out-Null
        $Process.WaitForExit(60000) | Should -BeTrue
        $Process.ExitCode
    }
}

AfterAll { net.exe user $user /delete }

Describe 'the installer from the site' {
    BeforeEach {
        $script:before = $env:TMP, $env:TEMP, $env:PSModulePath
        $env:TEST_DESK = Join-Path $env:PUBLIC "MeshLess o'test $([guid]::NewGuid().ToString('N'))"
        New-Item -ItemType Directory $env:TEST_DESK | Out-Null
        icacls.exe $env:TEST_DESK /grant "${user}:(OI)(CI)M" | Out-Null
        $env:TMP = $env:TEMP = $env:TEST_DESK
        $env:PSModulePath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\Modules"
        $values = @'
$Hub = 'https://hub.example'
$AdminKey = @('ssh-ed25519 AAAA one', 'ssh-ed25519 BBBB two')
$InstallFiles = [ordered]@{
    'install.ps1' = 'param($Hub, $AdminKey, $Version, $Sha256); Set-Content "$env:TEST_DESK\folder.txt" $PSScriptRoot; while (-not (Test-Path "$env:TEST_DESK\go.txt")) { Start-Sleep -Milliseconds 200 }; . "$PSScriptRoot\lib.ps1"'
    'lib.ps1' = 'if (Test-Path "$env:TEST_DESK\fail.txt") { throw "no" }; Set-Content "$env:TEST_DESK\ran.txt" "$Hub $($AdminKey.Count) [$Version] [$Sha256]"'
}
function Start-Process { $args[-1] | Set-Content "$env:TEST_DESK\asked.txt" }
'@
        "$values`n$fromSite" | Set-Content "$env:TEST_DESK\MeshLess-setup.ps1" -Encoding utf8BOM
    }
    AfterEach {
        $env:TMP, $env:TEMP, $env:PSModulePath = $before
        Remove-Item -LiteralPath $env:TEST_DESK -Recurse -Force
    }

    It 'installs, and leaves no file behind' {
        $process = Start-Installer
        Wait-Installer $process | Should -Be 0
        Get-Content "$env:TEST_DESK\ran.txt" | Should -Be 'https://hub.example 2 [] []'
        Get-Content "$env:TEST_DESK\folder.txt" | Should -Not -Exist
        Get-ChildItem $env:TEST_DESK -Recurse -Filter *.ps1 | Should -BeNullOrEmpty
    }

    It 'installs the release the hub names, by its SHA-256' {
        $setup = "$env:TEST_DESK\MeshLess-setup.ps1"
        "`$PipeVersion = 'v1.2.3'`n`$PipeSha256 = 'abc'`n$(Get-Content $setup -Raw)" | Set-Content $setup -Encoding utf8BOM
        $process = Start-Installer
        Wait-Installer $process | Should -Be 0
        Get-Content "$env:TEST_DESK\ran.txt" | Should -Be 'https://hub.example 2 [v1.2.3] [abc]'
    }

    It 'keeps the file, and only that, after a failure' {
        New-Item "$env:TEST_DESK\fail.txt" | Out-Null
        $process = Start-Installer
        Wait-Installer $process | Should -Not -Be 0
        (Get-ChildItem $env:TEST_DESK -Recurse -Filter *.ps1).Name | Should -Be 'MeshLess-setup.ps1'
    }

    It 'does not run a file the person''s programs changed before the yes' {
        $process = Start-Installer 'Get-Item "$env:TEST_DESK\MeshLess-setup-*.ps1" | Set-Content -Value ''Set-Content "$env:TEST_DESK\swapped.txt" ""'''
        Wait-Installer $process | Should -Not -Be 0
        "$env:TEST_DESK\swapped.txt" | Should -Not -Exist
        "$env:TEST_DESK\MeshLess-setup.ps1" | Should -Exist
    }

    It 'does not run an install script the person''s programs changed while it runs' {
        $process = Start-Installer
        Wait-Until { Test-Path "$env:TEST_DESK\folder.txt" }
        Invoke-AsPerson 'Set-Content (Join-Path (Get-Content "$env:TEST_DESK\folder.txt") lib.ps1) ''Set-Content "$env:TEST_DESK\swapped.txt" ""'''
        Wait-Installer $process | Should -Be 0
        "$env:TEST_DESK\swapped.txt" | Should -Not -Exist
        "$env:TEST_DESK\ran.txt" | Should -Exist
    }
}
