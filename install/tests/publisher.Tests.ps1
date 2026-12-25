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
        # Windows' own program (which counts as signed, by Windows' catalog) with MeshLess's name in it.
        $script:other = [IO.File]::ReadAllBytes("$env:SystemRoot\System32\where.exe")
        [IO.File]::WriteAllBytes($path, $other + [Text.Encoding]::ASCII.GetBytes($PipeProduct))
        # In this scope: publisher.ps1 was read into one that hides $script:.
        Set-Variable PublisherSha256 $testName
        Set-Variable PublisherIssuer 'Test'
        $script:trusted = @{ Status = 'Valid'; SignerCertificate = $certificate; TimeStamperCertificate = $certificate }
    }

    It 'lets only the bytes of the last unsigned release have no signature' {
        $UnsignedSha256 | Should -Be '14274fe03d34c795af83081ffe0563bc5c8ee3a1f61d618b18f93b7b722f3b42'
        Set-Variable UnsignedSha256 (Get-FileHash $path -Algorithm SHA256).Hash.ToLower()
        Assert-PipePublisher $path 'v0.8.22'
        $path | Should -Exist
    }

    It 'refuses and deletes an unsigned program of <_>' -ForEach 'v0.1.0', 'v0.8.22', 'v0.8.23', 'v0.10.0', 'v1.0.0', 'v0.8.22-test', 'main', '' {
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

    It 'refuses the publisher''s name on a certificate of another authority' {
        Set-Variable PublisherIssuer 'SSL Corp'
        Mock Get-AuthenticodeSignature { [pscustomobject] $trusted }
        { Assert-PipePublisher $path 'v1.0.0' } | Should -Throw '*issued by CN=MeshLess test, O=Test, not by SSL Corp*'
    }

    It 'refuses another program of the publisher, <Name>' -ForEach @(
        @{ Name = 'which does not name itself MeshLess'; Text = 'path other' }
        @{ Name = 'also with the name put where the signature does not cover it'; Text = $null }
    ) {
        $bytes = $other + [Text.Encoding]::ASCII.GetBytes($(if ($Text) { $Text } else { $PipeProduct }))
        [BitConverter]::GetBytes($other.Length).CopyTo($bytes, [BitConverter]::ToInt32($bytes, 0x3C) + 168)
        if ($Text) { [BitConverter]::GetBytes(0).CopyTo($bytes, [BitConverter]::ToInt32($bytes, 0x3C) + 168) }
        [IO.File]::WriteAllBytes($path, $bytes)
        Mock Get-AuthenticodeSignature { [pscustomobject] $trusted }
        { Assert-PipePublisher $path 'v1.0.0' } | Should -Throw '*is another program*'
        $path | Should -Not -Exist
    }

    It 'refuses a signature with no timestamp' {
        $trusted.TimeStamperCertificate = $null
        Mock Get-AuthenticodeSignature { [pscustomobject] $trusted }
        { Assert-PipePublisher $path 'v1.0.0' } | Should -Throw '*no timestamp*'
    }
}
