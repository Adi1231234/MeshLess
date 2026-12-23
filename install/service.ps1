# The MeshLess-pipe service: its registration with Windows, made on a first install and taken out by
# the uninstaller (an update keeps it, swap.ps1), its stopping, and the putting aside of its program.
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
    Stop-DeletingPipeService
    if (Get-Service $PipeService -ErrorAction SilentlyContinue) {
        throw "Windows is deleting the $PipeService service but cannot finish while another program has it open. Close the Services window (services.msc) and any other program that shows Windows services, or restart the PC, then run this again."
    }
}

# Stops the service marked for deletion. Stop-Service fails when the service is deleted the moment it
# stops, before it sees it stopped.
function Stop-DeletingPipeService {
    try { Stop-Service $PipeService } catch { if (Get-Service $PipeService -ErrorAction SilentlyContinue) { throw } }
}

# Registers the service for the program at $New, put in place first, and starts it.
function Add-PipeService([string] $New) {
    [void](Move-PipeProgramAside)  # a program left by a failed install, which may still run
    Move-Item -LiteralPath $New $PipeProgram
    Invoke-Checked $PipeProgram @('service', 'install', '--config', $PipeConfig)
    Start-Service $PipeService
}

# Stops the service and waits for its process to end: Windows reports a service stopped a moment
# before its process has ended (docs/findings.md), and the program that starts next should not
# run beside the one still closing its connections. Only the service's own process: a screen
# helper or a `forward` still running the old program does not stop the update.
function Stop-PipeService {
    $servicePid = (Get-CimInstance Win32_Service -Filter "Name = '$PipeService'").ProcessId
    Stop-Service $PipeService
    if ($servicePid) { Wait-ProcessEnd $servicePid }
}

# Renames the installed program to a name of its own beside it and answers that name, or $null
# when there is no program there. Windows will not overwrite or delete a program that some process
# runs, but lets it be renamed.
function Move-PipeProgramAside {
    if (-not (Test-Path -LiteralPath $PipeProgram)) { return $null }
    $aside = Join-Path $PipeHome "MeshLess-pipe.$([guid]::NewGuid().ToString('N')).old"
    Move-Item -LiteralPath $PipeProgram $aside
    $aside
}

# Deletes the programs put aside. One that a process still runs cannot be deleted yet and stays,
# for the next install (or the uninstaller, with the whole folder) to delete.
function Remove-AsidePipeProgram {
    foreach ($old in @(Get-ChildItem -LiteralPath $PipeHome -Filter 'MeshLess-pipe.*.old')) {
        try { Remove-Item -LiteralPath $old.FullName -Force }
        catch { Write-Warning "$($old.Name) is still in use, so it stays until the next install: $($_.Exception.Message)" }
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
    Stop-DeletingPipeService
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
