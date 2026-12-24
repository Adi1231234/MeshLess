# Where a release's program comes from and what it is checked against, and that a rollout hands both
# on: curl.exe is a stand-in, so nothing is downloaded and nothing on the machine changes.

BeforeAll {
    $ErrorActionPreference = 'Stop'
    $install = Split-Path $PSScriptRoot
    . "$install\lib.ps1"
    . "$install\release.ps1"
    $script:api = "https://api.github.com/repos/$PipeRepo/releases"
    $script:files = "https://github.com/$PipeRepo/releases/download"
}

Describe 'Save-ReleasePipe' {
    BeforeEach {
        $script:asked = @()
        $script:program = 'the program'
        $script:digest = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::ASCII.GetBytes($program))).Replace('-', '')
        $script:path = "$TestDrive\program.exe"
        Mock curl.exe {
            $script:asked += $args[-1]
            $global:LASTEXITCODE = 0
            if ($args -notcontains '-o') {
                return @{ assets = @(@{ name = $PipeAsset; digest = "sha256:$digest"; browser_download_url = "$files/v9/$PipeAsset" }) } | ConvertTo-Json -Depth 3
            }
            [IO.File]::WriteAllText($path, $program)
        }
    }

    It 'asks GitHub''s API nothing when it is given the tag and the SHA-256' {
        Save-ReleasePipe 'v1.2.3' $path $digest
        $asked | Should -Be "$files/v1.2.3/$PipeAsset"
        Get-Content $path | Should -Be $program
    }

    It 'refuses and deletes a download that is not the one given' {
        { Save-ReleasePipe 'v1.2.3' $path ('0' * 64) } | Should -Throw '*is not the one GitHub published*'
        $path | Should -Not -Exist
    }

    It 'downloads nothing for <Name>' -ForEach @(
        @{ Name = 'a SHA-256 with no tag'; Tag = ''; Sha256 = 'a' * 64 }
        @{ Name = 'what is no SHA-256'; Tag = 'v1.2.3'; Sha256 = 'a' * 63 }
    ) {
        { Save-ReleasePipe $Tag $path $Sha256 } | Should -Throw '*Sha256*'
        $asked | Should -BeNullOrEmpty
    }

    It 'without a SHA-256 checks against the one GitHub''s API answers' {
        Save-ReleasePipe '' $path
        Save-ReleasePipe 'v9' $path
        $asked | Should -Be "$api/latest", "$files/v9/$PipeAsset", "$api/tags/v9", "$files/v9/$PipeAsset"
        $script:program = 'another program'
        { Save-ReleasePipe 'v9' $path } | Should -Throw '*is not the one GitHub published*'
    }
}

Describe 'the update a rollout starts on a PC' {
    BeforeEach {
        $script:work = "$TestDrive\$([guid]::NewGuid())"
        New-Item -ItemType Directory "$work\repo\install" | Out-Null
        Copy-Item "$install\..\tools\rollout\update.ps1" $work
        Mock curl.exe {
            Compress-Archive "$work\repo" $args[$args.IndexOf('-o') + 1]
            $global:LASTEXITCODE = 0
        }
    }

    It 'hands the tag and the SHA-256 to <Name>' -ForEach @(
        @{ Name = 'install.ps1'; Script = 'param($Version, $Sha256)'; Given = 'v1.2.3 abc' }
        @{ Name = 'one from before it took a SHA-256, the tag alone'; Script = 'param($Version)'; Given = 'v1.2.3 ' }
    ) {
        Set-Content "$work\repo\install\install.ps1" "$Script; Set-Content '$work\given.txt' `"`$Version `$Sha256`""
        & "$work\update.ps1" -Repo a/b -Ref v1 -Version v1.2.3 -Sha256 abc -Result "$work\result.txt"
        Get-Content "$work\result.txt" | Should -Be 'ok'
        Get-Content "$work\given.txt" | Should -Be $Given
    }
}
