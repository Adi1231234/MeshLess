# The MeshLess-pipe service: its registration with Windows, made on a first install and taken out by
# the uninstaller (an update keeps it, swap.ps1), its stopping, and its files changing places.
# The names and paths are pipe.ps1's.

# Windows deletes a service at once only when no program has it open. Otherwise, the Services
# window (services.msc) for one, it marks the service for deletion (DeleteFlag 1 in its registry
# key) and deletes it when the last such handle is closed; until then the service cannot be
# started (error 1058) and none of that name can be made. Measured in docs/findings.md.
function Test-PipeServiceDeleting {
    $key = "HKLM:\SYSTEM\CurrentControlSet\Services\$PipeService"
    (Get-ItemProperty $key -ErrorAction SilentlyContinue).DeleteFlag -eq 1
}

# Lets Windows finish deleting the service when it is marked for deletion: stopped, and with no
# other program holding it, it goes at once, and a new one can be made. A marked service cannot be
# started again, so stopping it loses nothing. When it is still there, a program holds it.
function Complete-PipeServiceDeletion {
    if (-not (Test-PipeServiceDeleting)) { return }
    Stop-PipeService
    if (Get-Service $PipeService -ErrorAction SilentlyContinue) {
        throw "Windows is deleting the $PipeService service but cannot finish while another program has it open. Close the Services window (services.msc) and any other program that shows Windows services, or restart the PC, then run this again."
    }
}

# Registers the service for the new set of $Update, put in place first, and starts it.
function Add-PipeService([string] $Update) {
    Move-PipeSet "$Update\new" "$Update\old"
    Invoke-Checked $PipeProgram @('service', 'install', '--config', $PipeConfig)
    Start-Service $PipeService
}

# Stops the service and waits for its process to end: Windows reports a service stopped a moment
# before its process has ended (docs/findings.md), and the program that starts next should not
# run beside the one still closing its connections. Only the service's own process: a screen
# helper or a `forward` still running the old program does not stop the update. Windows refuses a stop
# while the service starts, so that ends first. Stop-Service looks every 250 ms and fails when it never
# saw the service stopped: one marked for deletion is gone the moment it stops, and one that crashed less
# than 5 s ago Windows starts again even now. So it failed only when the same process still runs the
# service. Windows may so have started the program in place again when this returns.
function Stop-PipeService {
    $service = Get-Service $PipeService -ErrorAction SilentlyContinue
    if ($service.Status -eq 'StartPending') {
        try { $service.WaitForStatus('Running', '00:00:30') }
        catch [ServiceProcess.TimeoutException] { Write-Warning "The $PipeService service did not start within 30 s." }
    }
    $servicePid = Get-PipeServicePid
    try { Stop-Service $PipeService }
    catch { if ($servicePid -and (Get-PipeServicePid) -eq $servicePid) { throw } }
    if ($servicePid) { Wait-ProcessEnd $servicePid }
}

# The process that runs the service: 0 when it is stopped, nothing when there is no service.
function Get-PipeServicePid { (Get-CimInstance Win32_Service -Filter "Name = '$PipeService'").ProcessId }

# Has the service run the program now in place, also when Windows started the one before it meanwhile.
function Restart-PipeService {
    Stop-PipeService
    Start-Service $PipeService
}

# Puts the set in $From, the program and the scripts beside it, in place, and the program that is there,
# if any, in $To. Windows will not overwrite or delete a program that some process runs, but lets it be
# moved. The program leaves first and comes last, so however this is cut short, a program in place has
# its own scripts beside it. $OnScriptError gets the error of each script that cannot be replaced: a
# program that has it open denies that.
function Move-PipeSet([string] $From, [string] $To, [scriptblock] $OnScriptError = { throw $args[0] }) {
    if (Test-Path -LiteralPath $PipeProgram) { Move-Item -LiteralPath $PipeProgram $To }
    foreach ($script in Get-Item "$PipeHome\*.ps1") {
        try { Remove-Item -LiteralPath $script.FullName -Force } catch { & $OnScriptError $_ }
    }
    foreach ($script in Get-Item "$From\*.ps1") {
        try { Copy-Item -LiteralPath $script.FullName $PipeHome -Force } catch { & $OnScriptError $_ }
    }
    Move-Item -LiteralPath (Join-Path $From (Split-Path $PipeProgram -Leaf)) $PipeHome
}

# Deletes the folders of updates, and what earlier releases put beside the program (Get-ChildItem with
# -Include would leave the folders out). One with a program that a process still runs stays, for the
# next install (or the uninstaller, with the whole folder) to delete.
function Remove-PipeUpdate {
    foreach ($left in @(Get-Item "$PipeHome\*" -Include 'update.*', 'MeshLess-pipe.*.old', 'MeshLess-pipe.new')) {
        try { Remove-Item -LiteralPath $left.FullName -Recurse -Force }
        catch { Write-Warning "$($left.Name) is still in use, so it stays until the next install: $($_.Exception.Message)" }
    }
}

# Takes the service out of Windows and stops it, when it is there. Deleted first, while it runs:
# when Windows refuses, nothing has changed and the PC stays reachable. One already marked for
# deletion goes once nothing has it open: asking again would only fail.
function Remove-PipeService {
    if (-not (Get-Service $PipeService -ErrorAction SilentlyContinue)) { return }
    if (-not (Test-PipeServiceDeleting)) {
        Invoke-Checked $PipeProgram @('service', 'uninstall', '--config', $PipeConfig)
    }
    Stop-PipeService
    Wait-PipeProgramFree
}

# Windows reports the service stopped a moment before its processes (the service and any screen
# helper) end and let go of the program, whose folder the uninstaller then deletes. Only processes
# of this program are waited for: a `MeshLess-pipe forward` run from elsewhere on the same PC never
# ends on its own.
function Wait-PipeProgramFree {
    $filter = "ExecutablePath = '$($PipeProgram -replace '\\', '\\')'"
    foreach ($p in @(Get-CimInstance Win32_Process -Filter $filter)) { Wait-ProcessEnd $p.ProcessId }
}
