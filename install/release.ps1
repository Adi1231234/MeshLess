# The pipe's program from a GitHub release, installed only when its SHA-256 is the one GitHub
# published for it. GitHub computes that digest itself when the file is uploaded and lists it as
# the asset's `digest` ("sha256:<hex>") in its releases API. It must be signed too (publisher.ps1).
# GitHub answers 60 such calls an hour for one public address (docs/findings.md), so an install that
# is told the tag and the digest makes none: whoever installs many PCs asks once, for all of them.

$PipeRepo = 'Adi1231234/MeshLess'
$PipeAsset = 'MeshLess-pipe.exe'

# The release's entry for the program (its address and digest): the tag given, or the latest. With
# $Sha256, the digest GitHub published for that tag's program, there is nothing to ask GitHub.
function Get-PipeAsset([string] $Version, [string] $Sha256) {
    if ($Sha256) {
        if (-not $Version) { throw '-Sha256 needs -Version, the tag of the release it is of.' }
        if ($Sha256 -notmatch '^[0-9a-fA-F]{64}$') { throw "-Sha256 $Sha256 is not a SHA-256 (64 hex digits)." }
        return [pscustomobject]@{
            browser_download_url = "https://github.com/$PipeRepo/releases/download/$Version/$PipeAsset"
            digest = "sha256:$Sha256"
        }
    }
    $which = if ($Version) { "tags/$Version" } else { 'latest' }
    $url = "https://api.github.com/repos/$PipeRepo/releases/$which"
    $json = curl.exe -fsSL -H 'Accept: application/vnd.github+json' $url
    if ($LASTEXITCODE) { throw "Could not read $url (curl exit code $LASTEXITCODE), so the download cannot be checked." }
    $asset = @(($json -join "`n" | ConvertFrom-Json).assets | Where-Object name -EQ $PipeAsset)
    if ($asset.Count -ne 1) { throw "Release $which of $PipeRepo has no $PipeAsset." }
    $asset[0]
}

# Deletes the file at $Path and stops, unless its SHA-256 is the one in $Digest ("sha256:<hex>").
function Assert-PipeDigest([string] $Path, [string] $Digest) {
    if ($Digest -notmatch '^sha256:([0-9a-fA-F]{64})$') {
        Remove-Item $Path -Force
        throw "GitHub published no SHA-256 for $PipeAsset, so the download cannot be checked: not installing it."
    }
    $expected = $Matches[1]
    $actual = (Get-FileHash $Path -Algorithm SHA256).Hash.ToLower()
    if ($actual -ne $expected) {  # -ne ignores case
        Remove-Item $Path -Force
        throw "The downloaded $PipeAsset is not the one GitHub published (SHA-256 $actual, published $expected): not installing it."
    }
}

# Downloads the program of release $Version (the latest without it) to $Path, checks it and answers the
# release's tag.
function Save-ReleasePipe([string] $Version, [string] $Path, [string] $Sha256) {
    $asset = Get-PipeAsset $Version $Sha256
    Invoke-Checked curl.exe @('-fsSL', '-o', $Path, $asset.browser_download_url)
    Assert-PipeDigest $Path $asset.digest
    $tag = ($asset.browser_download_url -split '/')[-2]  # .../download/<tag>/<file>
    Assert-PipePublisher $Path $tag
    Write-Host "Downloaded $($asset.browser_download_url); its SHA-256 is the one GitHub published."
    $tag
}
