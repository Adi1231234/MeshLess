# Helpers shared by the install steps.

$MeshLessData = Join-Path $env:ProgramData 'MeshLess'
$AdminsSid = 'S-1-5-32-544'
$SystemSid = 'S-1-5-18'

# Lets only SYSTEM and the Administrators group read or change a file or folder.
# A folder's grant is passed on to what it holds; a file's must not carry those flags, or it is
# granted nothing at all.
function Protect-AdminOnly([string] $Path) {
    $inherit = if (Test-Path $Path -PathType Container) { '(OI)(CI)' } else { '' }
    icacls $Path /inheritance:r /grant:r "*${SystemSid}:${inherit}F" "*${AdminsSid}:${inherit}F" | Out-Null
    if ($LASTEXITCODE) { throw "icacls failed on $Path" }
}

# Writes a text file as UTF-8 without a byte order mark, which sshd and Go both expect.
function Set-PlainText([string] $Path, [string] $Text) {
    [IO.File]::WriteAllText($Path, $Text, [Text.UTF8Encoding]::new($false))
}

# Windows paths ignore case, so a folder made under the old spelling (meshless) keeps it: give it
# the spelling of $Path. Its contents and permissions stay as they are.
function Set-FolderCase([string] $Path) {
    $leaf = Split-Path $Path -Leaf
    $dir = Get-ChildItem -LiteralPath (Split-Path $Path) -Directory | Where-Object Name -eq $leaf
    if (-not $dir -or $dir.Name -ceq $leaf) { return }
    Rename-Item -LiteralPath $dir.FullName "$leaf.renaming"
    Rename-Item -LiteralPath "$Path.renaming" $leaf
}

# Runs a native program and stops the install when it fails.
function Invoke-Checked([string] $Exe, [string[]] $Arguments) {
    & $Exe @Arguments
    if ($LASTEXITCODE) { throw "$Exe $($Arguments -join ' ') failed with exit code $LASTEXITCODE" }
}
