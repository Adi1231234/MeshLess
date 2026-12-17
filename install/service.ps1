# The MeshLess-pipe service's registration with Windows: made on a first install, taken out by the
# uninstaller. An update keeps it (swap.ps1). The names and paths are pipe.ps1's.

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
    # Stop-Service fails when the service is deleted the moment it stops, before it sees it stopped.
    try { Stop-Service $PipeService } catch { if (Get-Service $PipeService -ErrorAction SilentlyContinue) { throw } }
    if (Get-Service $PipeService -ErrorAction SilentlyContinue) {
        throw "Windows is deleting the $PipeService service but cannot finish while another program has it open. Close the Services window (services.msc) and any other program that shows Windows services, or restart the PC, then run this again."
    }
}

# Registers the service for the program at $New, put in place first, and starts it.
function Add-PipeService([string] $New) {
    [void](Move-PipeProgramAside)  # a program left by a failed install, which may still run
    Move-Item -LiteralPath $New $PipeProgram
    Invoke-Checked $PipeProgram @('service', 'install', '--config', $PipeConfig)
    Start-Service $PipeService
}

# Stops the service and takes it out of Windows, when it is there. One already marked for
# deletion goes once nothing has it open: asking again would only fail.
function Remove-PipeService {
    if (-not (Get-Service $PipeService -ErrorAction SilentlyContinue)) { return }
    Stop-Service $PipeService
    Wait-PipeProgramFree
    if (-not (Test-PipeServiceDeleting)) {
        Invoke-Checked $PipeProgram @('service', 'uninstall', '--config', $PipeConfig)
    }
}

# Windows reports the service stopped a moment before its processes (the service and any screen
# helper) end and let go of the program, whose folder the uninstaller then deletes. Only processes
# of this program are waited for: a `MeshLess-pipe forward` run from elsewhere on the same PC never
# ends on its own. WaitForExit, since Wait-Process throws for a process that ends while it starts
# waiting.
function Wait-PipeProgramFree {
    $filter = "ExecutablePath = '$($PipeProgram -replace '\\', '\\')'"
    foreach ($p in @(Get-CimInstance Win32_Process -Filter $filter)) {
        Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue | ForEach-Object { [void]$_.WaitForExit(30000) }
    }
}
