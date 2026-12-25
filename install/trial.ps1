# Tries a program before it takes any place on the PC, so one that Windows will not run is found while
# there is nothing to undo, and so is another version than the one asked for.

$BlockedByPolicy = 4551  # ERROR_SYSTEM_INTEGRITY_POLICY_VIOLATION

# $Tag is the release $Program is from; '' for a file of one's own (-PipeExe), which may be any version.
function Assert-PipeProgram([string] $Program, [string] $Tag) {
    try { $version = Invoke-Checked $Program @('version') }
    catch {
        $reason = $_.Exception.GetBaseException()
        if ($reason -isnot [ComponentModel.Win32Exception] -or $reason.NativeErrorCode -ne $BlockedByPolicy) { throw }
        if (Test-SmartAppControl) {
            throw "Windows' Smart App Control blocks programs that are not signed or not trusted. It blocked this version of MeshLess, so it was not installed."
        }
        throw 'An Application Control policy on this PC blocks programs it does not allow. It blocked this version of MeshLess, so it was not installed.'
    }
    if ($Tag -and "$version" -cne $Tag) { throw "The program of release $Tag says it is '$version', so it was not installed." }
}

# Is Smart App Control on, and not only evaluating (2)? Without it, the policy is an organization's own.
function Test-SmartAppControl {
    (Get-ItemProperty HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy -ErrorAction SilentlyContinue).VerifiedAndReputablePolicyState -eq 1
}
