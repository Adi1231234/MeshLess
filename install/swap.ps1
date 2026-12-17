# An update: the service's program replaced by a new one, without ever leaving the PC with no
# working MeshLess. Windows will not overwrite or delete a program that some process runs, but
# lets it be renamed: so the old program is renamed aside, the new one takes its name, and the
# service, registered as it was, starts the new one. The names and paths are pipe.ps1's.

# Puts the program at $New in the service's place and starts it. Whatever goes wrong, the service
# is left running a program: the old one when the new one cannot take its place or does not start.
function Update-PipeProgram([string] $New) {
    Stop-Service $PipeService
    try { $old = Move-PipeProgramAside }
    catch {
        $failure = Get-ErrorReason $_
        Start-Service $PipeService
        Remove-Item -LiteralPath $New -Force
        throw "$PipeProgram could not be renamed, so it was not replaced and the service runs it again: $failure Close the program that has it open and run this again."
    }
    try {
        Move-Item -LiteralPath $New $PipeProgram
        Start-Service $PipeService
    } catch {
        if (-not $old) { throw }
        $failure = Get-ErrorReason $_
        Restore-PipeProgram $old
        throw "The new program did not take over ($failure), so the earlier one was put back and runs again."
    }
}

# Puts the program at $Old back in the service's place, the new one aside, and starts it.
function Restore-PipeProgram([string] $Old) {
    Stop-Service $PipeService
    [void](Move-PipeProgramAside)
    Move-Item -LiteralPath $Old $PipeProgram
    Start-Service $PipeService
}

# Renames the installed program to a name of its own beside it and answers that name, or $null
# when there is no program there.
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
