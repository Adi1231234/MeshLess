# Is a release's program MeshLess's, signed by its publisher? Beside its SHA-256 (release.ps1), which
# says it is the file GitHub holds: the signature says who made it, and Smart App Control asks for one.

# The one program that may have no signature: v0.8.22's, the last release from before they were signed.
# Known by its bytes, as a tag or a version is only what the file is called.
$UnsignedSha256 = '14274fe03d34c795af83081ffe0563bc5c8ee3a1f61d618b18f93b7b722f3b42'
# The SHA-256 of the certificate's name (its CN, in UTF-8), as the name of a person is not written in
# this repo. Not its thumbprint: that changes each time the certificate is renewed.
$PublisherSha256 = '3473a8aa16146a33e24331498f7e22e415011039dc823c327ade8ab3e0095a07'
# The organization of the authority that issued the certificate, SSL.com's, as it writes it: its newer
# issuing certificates have the longer form (https://www.ssl.com/repository/). Another authority could
# give someone else a certificate with the same name on it.
$PublisherIssuers = 'SSL Corp', 'SSL Corporation'
# What Go writes into the program itself, under the signature (`go version -m`): the publisher signs
# other programs too.
$PipeProduct = "path`tgithub.com/Adi1231234/MeshLess/pipe/cmd/MeshLess-pipe`n"

function Get-CertificateNameSha256([Security.Cryptography.X509Certificates.X509Certificate2] $Certificate) {
    $name = $Certificate.GetNameInfo('SimpleName', $false)
    $sha256 = [Security.Cryptography.SHA256]::Create()
    [BitConverter]::ToString($sha256.ComputeHash([Text.Encoding]::UTF8.GetBytes($name))).Replace('-', '')
}

# Does the 64-bit program $Path name itself MeshLess's? Read without running it, and only up to its
# certificates, which are at its end: a signature does not cover what is put there.
function Test-PipeProduct([string] $Path) {
    $bytes = [IO.File]::ReadAllBytes($Path)
    $header = [BitConverter]::ToInt32($bytes, 0x3C)
    if ([BitConverter]::ToUInt16($bytes, $header + 24) -ne 0x20B) { return $false }  # not 64-bit
    $end = [BitConverter]::ToInt32($bytes, $header + 168)  # where the certificates start, or 0
    if (-not $end) { $end = $bytes.Length }
    [Text.Encoding]::GetEncoding(28591).GetString($bytes, 0, $end).Contains($PipeProduct)
}

# Stops unless $Path is MeshLess's program, signed by the publisher, with a certificate of its authority
# that Windows trusts, and timestamped, so that the signature stays valid when the certificate expires.
function Assert-PipeSignature([string] $Path) {
    $signature = Get-AuthenticodeSignature $Path
    if ($signature.Status -ne 'Valid') { throw "The signature of $Path is not valid: $($signature.StatusMessage)" }
    if ((Get-CertificateNameSha256 $signature.SignerCertificate) -ne $PublisherSha256) {
        throw "$Path is signed by $($signature.SignerCertificate.Subject), not by MeshLess's publisher."
    }
    $issuer = $signature.SignerCertificate.IssuerName.Format($true) -split '\r?\n'
    if (-not ($PublisherIssuers | Where-Object { $issuer -ccontains "O=$_" })) {
        throw "The certificate $Path is signed with was issued by $($signature.SignerCertificate.Issuer), not by $($PublisherIssuers -join ' or ')."
    }
    if (-not $signature.TimeStamperCertificate) { throw "The signature of $Path has no timestamp." }
    if (-not (Test-PipeProduct $Path)) { throw "$Path is signed by MeshLess's publisher, but is another program." }
}

# The same for the program of release $Tag, which is deleted when it fails.
function Assert-PipePublisher([string] $Path, [string] $Tag) {
    if ((Get-FileHash $Path -Algorithm SHA256).Hash -eq $UnsignedSha256) { return }
    try { Assert-PipeSignature $Path }
    catch {
        Remove-Item $Path -Force
        throw "Not installing MeshLess $Tag. $_"
    }
}
