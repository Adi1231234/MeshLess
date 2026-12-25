# A release's program must say it is that release: a fake one that calls itself GOOD, downloaded by a
# stand-in, in a folder that is not the PC's own.

BeforeAll {
    $ErrorActionPreference = 'Stop'
    . "$PSScriptRoot\helpers.ps1"
    . "$install\release.ps1"
    Build-FakePipe GOOD
    $script:good = "$TestDrive\GOOD.exe"
}

Describe 'the program of an update' {
    BeforeEach {
        Set-Variable PipeHome "$TestDrive\$([guid]::NewGuid())"
        $script:hub = 'https://hub.example'
        Mock Save-ReleasePipe { Copy-Item $good $Path; $downloaded }
        # The rest of an install, which would change the PC.
        foreach ($name in 'Wait-PipeUpdateCheck', 'Complete-PipeServiceDeletion', 'Get-PipeFootprint', 'Write-PipeConfig',
            'Update-PipeProgram', 'Add-PipeService', 'Enable-SoftwareSasGeneration', 'Undo-PipeInstall', 'Get-PipeUpdateCheck',
            'Remove-PipeUpdate') { Mock $name { } }
    }

    It 'is refused when the release <Tag> is another version, before anything changes' -ForEach @(
        @{ Tag = 'v1.2.3' }
        @{ Tag = 'good' }
    ) {
        $script:downloaded = $Tag
        { Install-MeshLessPipe -Hub $hub } | Should -Throw "*release $Tag says it is 'GOOD'*not installed*"
        Should -Invoke Write-PipeConfig -Times 0 -Exactly
        Should -Invoke Add-PipeService -Times 0 -Exactly
        Should -Invoke Update-PipeProgram -Times 0 -Exactly
    }

    It 'is taken when it is the version of its release' {
        $script:downloaded = 'GOOD'
        Install-MeshLessPipe -Hub $hub
        Should -Invoke Write-PipeConfig -Times 1 -Exactly
    }

    It 'may be any version when it is a file of one''s own' {
        Install-MeshLessPipe -Hub $hub -PipeExe $good
        Should -Invoke Write-PipeConfig -Times 1 -Exactly
    }
}
