# Helpers shared by the install steps.

$AdminsSid = 'S-1-5-32-544'
$SystemSid = 'S-1-5-18'

# Lets only SYSTEM and the Administrators group read or change a file or folder.
# A folder's grant is passed on to what it holds; a file's must not carry those flags, or it is
# granted nothing at all. Then checks that they own it and all it holds (Assert-AdminOwned).
function Protect-AdminOnly([string] $Path) {
    $inherit = if (Test-Path $Path -PathType Container) { '(OI)(CI)' } else { '' }
    icacls $Path /inheritance:r /grant:r "*${SystemSid}:${inherit}F" "*${AdminsSid}:${inherit}F" | Out-Null
    if ($LASTEXITCODE) { throw "icacls failed on $Path" }
    Assert-AdminOwned $Path
}

# Stops unless SYSTEM or the Administrators group owns $Path and everything in it. Any user may
# make a folder in ProgramData, or slip a file into a new one before it is protected, and an owner
# can always grant itself access again: what someone else made is not trusted, nor read.
function Assert-AdminOwned([string] $Path) {
    foreach ($item in @(Get-Item -LiteralPath $Path -Force) + @(Get-ChildItem -LiteralPath $Path -Recurse -Force)) {
        $acl = $item.GetAccessControl('Owner')
        if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $SystemSid, $AdminsSid) {
            throw "$($item.FullName) belongs to $($acl.Owner), not to SYSTEM or the administrators, so it was not made by this installer: check it, delete it and run again."
        }
    }
}

# Opens the event $Name, made when there is none: one name for every session, and only SYSTEM and the
# Administrators group may wait for it or set it. Once set it stays set while anyone has it open.
function Open-AdminEvent([string] $Name) {
    $access = [Security.AccessControl.EventWaitHandleSecurity]::new()
    foreach ($sid in $SystemSid, $AdminsSid) {
        $access.AddAccessRule([Security.AccessControl.EventWaitHandleAccessRule]::new([Security.Principal.SecurityIdentifier]::new($sid), 'FullControl', 'Allow'))
    }
    $isNew = $false
    [Threading.EventWaitHandle]::new($false, 'ManualReset', "Global\$Name", [ref] $isNew, $access)
}

# Writes a text file as UTF-8 without a byte order mark, which Go's JSON reader expects.
function Set-PlainText([string] $Path, [string] $Text) {
    [IO.File]::WriteAllText($Path, $Text, [Text.UTF8Encoding]::new($false))
}

# Runs a native program and stops the install when it fails.
function Invoke-Checked([string] $Exe, [string[]] $Arguments) {
    & $Exe @Arguments
    if ($LASTEXITCODE) { throw "$Exe $($Arguments -join ' ') failed with exit code $LASTEXITCODE" }
}

# Waits up to 30 s for the process $Id to end, when it still runs. WaitForExit, since Wait-Process
# throws for a process that ends while it starts waiting.
function Wait-ProcessEnd([int] $Id) {
    Get-Process -Id $Id -ErrorAction SilentlyContinue | ForEach-Object { [void]$_.WaitForExit(30000) }
}

# The innermost reason of an error: Windows' own words, which PowerShell's service cmdlets wrap
# twice in messages of their own.
function Get-ErrorReason([Management.Automation.ErrorRecord] $ErrorRecord) {
    $e = $ErrorRecord.Exception
    while ($e.InnerException) { $e = $e.InnerException }
    $e.Message
}

# Stops in 32-bit Windows PowerShell on 64-bit Windows: it sees Program Files (x86) as
# $env:ProgramFiles and a registry of its own, so the program and the Ctrl+Alt+Del policy would
# land where the service's updates, its uninstaller and Windows do not look.
function Assert-NativePowerShell {
    if ([Environment]::Is64BitOperatingSystem -and -not [Environment]::Is64BitProcess) {
        throw "Run this in 64-bit Windows PowerShell ($env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe), not the (x86) one."
    }
}
