# Whose signature a release's program must have: files signed with a throwaway certificate, which this
# test makes and deletes. No PC trusts it, so where a test needs a trusted one Windows' answer is
# a stand-in that holds the real certificate.

BeforeAll {
    $ErrorActionPreference = 'Stop'
    . "$(Split-Path $PSScriptRoot)\publisher.ps1"
    $script:certificate = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=MeshLess test, O=Test' `
        -CertStoreLocation Cert:\CurrentUser\My -NotAfter (Get-Date).AddHours(1)
    $script:ownName = $PublisherSha256
    $script:testName = Get-CertificateNameSha256 $certificate
}

AfterAll { Remove-Item "Cert:\CurrentUser\My\$($certificate.Thumbprint)" -DeleteKey }

Describe 'Assert-PipePublisher' {
    BeforeEach {
        $script:path = "$TestDrive\program.exe"
        # A byte more than Windows' own program: that one counts as signed, by Windows' catalog.
        [IO.File]::WriteAllBytes($path, [IO.File]::ReadAllBytes("$env:SystemRoot\System32\where.exe") + [byte] 0)
        Set-Variable PublisherSha256 $testName  # in this scope: publisher.ps1 was read into one that hides $script:
        $script:trusted = @{ Status = 'Valid'; SignerCertificate = $certificate; TimeStamperCertificate = $certificate }
    }

    It 'lets <_>, from before the first signed release, have no signature' -ForEach 'v0.8.22', 'v0.8.9', 'v0.1.0' {
        Assert-PipePublisher $path $_
        $path | Should -Exist
    }

    It 'refuses and deletes an unsigned program of <_>' -ForEach 'v0.8.23', 'v0.10.0', 'v1.0.0', 'v0.8.22-test', 'main', '' {
        { Assert-PipePublisher $path $_ } | Should -Throw 'Not installing*signature*not valid*'
        $path | Should -Not -Exist
    }

    It 'refuses the publisher''s name on a certificate Windows does not trust' {
        (Set-AuthenticodeSignature $path $certificate).SignerCertificate.Thumbprint | Should -Be $certificate.Thumbprint
        { Assert-PipePublisher $path 'v1.0.0' } | Should -Throw '*not valid*'
    }

    It 'takes a trusted, timestamped signature of the publisher' {
        Mock Get-AuthenticodeSignature { [pscustomobject] $trusted }
        Assert-PipePublisher $path 'v1.0.0'
        $path | Should -Exist
    }

    It 'refuses a trusted signature of another publisher' {
        Set-Variable PublisherSha256 $ownName
        Mock Get-AuthenticodeSignature { [pscustomobject] $trusted }
        { Assert-PipePublisher $path 'v1.0.0' } | Should -Throw '*signed by CN=MeshLess test, O=Test, not by*'
    }

    It 'refuses a signature with no timestamp' {
        $trusted.TimeStamperCertificate = $null
        Mock Get-AuthenticodeSignature { [pscustomobject] $trusted }
        { Assert-PipePublisher $path 'v1.0.0' } | Should -Throw '*no timestamp*'
    }
}
