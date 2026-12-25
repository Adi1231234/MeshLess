# Is a release's program signed by MeshLess's publisher? Beside its SHA-256 (release.ps1), which says
# it is the file GitHub holds: the signature says who made it, and Smart App Control asks for one.

$FirstSigned = [version] '0.8.23'  # releases before it have no signature, and can still be installed
# The SHA-256 of the certificate's name (its CN, in UTF-8), as the name of a person is not written in
# this repo. Not its thumbprint: that changes each time the certificate is renewed.
$PublisherSha256 = '3473a8aa16146a33e24331498f7e22e415011039dc823c327ade8ab3e0095a07'

function Get-CertificateNameSha256([Security.Cryptography.X509Certificates.X509Certificate2] $Certificate) {
    $name = $Certificate.GetNameInfo('SimpleName', $false)
    $sha256 = [Security.Cryptography.SHA256]::Create()
    [BitConverter]::ToString($sha256.ComputeHash([Text.Encoding]::UTF8.GetBytes($name))).Replace('-', '')
}

# Stops unless $Path is signed by the publisher, with a certificate Windows trusts, and timestamped, so
# that the signature stays valid when the certificate expires.
function Assert-PipeSignature([string] $Path) {
    $signature = Get-AuthenticodeSignature $Path
    if ($signature.Status -ne 'Valid') { throw "The signature of $Path is not valid: $($signature.StatusMessage)" }
    if ((Get-CertificateNameSha256 $signature.SignerCertificate) -ne $PublisherSha256) {
        throw "$Path is signed by $($signature.SignerCertificate.Subject), not by MeshLess's publisher."
    }
    if (-not $signature.TimeStamperCertificate) { throw "The signature of $Path has no timestamp." }
}

# The same for the program of release $Tag, which is deleted when it fails. A tag that is no version
# counts as signed.
function Assert-PipePublisher([string] $Path, [string] $Tag) {
    if ($Tag -match '^v(\d+\.\d+\.\d+)$' -and [version] $Matches[1] -lt $FirstSigned) { return }
    try { Assert-PipeSignature $Path }
    catch {
        Remove-Item $Path -Force
        throw "Not installing MeshLess $Tag. $_"
    }
}
