# An update: the service's program replaced by a new one that has to prove itself. The old program
# is put aside, the new one takes its name, gives the service that is there its own registration
# (start type, recovery, description, dependencies), and the service starts it. Then a scheduled
# task, which outlives the install that made it, watches the new one and puts the old one back when
# it does not reach the hub or crashes (README.md, "An update that does not work"). The names and
# paths are pipe.ps1's; stopping the service and putting its program aside are service.ps1's;
# judging the new program is watch.ps1's.

$UpdateCheck = 'MeshLess update check'
$UpdateCheckSeconds = 240  # rollout.py allows 600 s for a whole update
$PipeLog = Join-Path $MeshLessData 'pipe.log'
$UpdateLog = Join-Path $MeshLessData 'update.log'
$UpdateUndone = 'The update was undone'

# Puts the program at $New in the service's place, starts it and waits for its check. Whatever
# goes wrong, the old one is put back and this fails with the reason.
function Update-PipeProgram([string] $New) {
    Stop-PipeService
    try { $old = Move-PipeProgramAside }
    catch {
        $failure = Get-ErrorReason $_
        Start-Service $PipeService
        Remove-Item -LiteralPath $New -Force
        throw "$PipeProgram could not be renamed, so it was not replaced and the service runs it again: $failure Close the program that has it open and run this again."
    }
    try {
        if ($old) { Register-PipeUpdateCheck $old }
        Move-Item -LiteralPath $New $PipeProgram
        Invoke-Checked $PipeProgram @('service', 'configure', '--config', $PipeConfig)
        Start-Service $PipeService
    } catch {
        if (-not $old) { throw }
        $failure = Get-ErrorReason $_
        Get-PipeUpdateCheck | Stop-ScheduledTask
        Restore-PipeProgram $old "the new program did not take over ($failure)"
        Remove-PipeUpdateCheck
        throw "The new program did not take over ($failure), so the earlier one was put back and runs again."
    }
    if (-not $old) { return }
    Wait-PipeUpdateCheck
    $verdict = Get-Content -LiteralPath $UpdateLog -Tail 1
    if ($verdict -like "*$UpdateUndone*") { throw $verdict }
}

# Starts the check of the program that is about to replace the one put aside at $Old, so an install
# that dies half way is undone too. The task runs as SYSTEM, with no window, from the scripts kept
# beside the program; Windows starts it again as it starts, for a PC restarted before the check
# ended. The service is stopped now: what its log gains from here on is the new program's. The
# task's description names the event that tells its end: a new name each time, since any user who
# knew it could make an event of that name first.
function Register-PipeUpdateCheck([string] $Old) {
    $log = Get-Item -LiteralPath $PipeLog -ErrorAction SilentlyContinue
    $logStart = if ($log) { $log.Length } else { 0 }
    $load = ('lib', 'pipe', 'service', 'swap', 'watch' | ForEach-Object { ". '$PipeHome\$_.ps1'" }) -join '; '
    $command = "`$ErrorActionPreference = 'Stop'; $load; Complete-PipeUpdate '$Old' $logStart $UpdateCheckSeconds"
    $action = New-ScheduledTaskAction -Execute "$PSHOME\powershell.exe" -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -Command `"$command`""
    # By default a task does not start, and is stopped, on a laptop that runs on its battery.
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask $UpdateCheck -Description "$UpdateCheck $([guid]::NewGuid())" -Action $action -Trigger (New-ScheduledTaskTrigger -AtStartup) -Settings $settings -User 'SYSTEM' -RunLevel Highest -Force | Start-ScheduledTask
}

function Get-PipeUpdateCheck { Get-ScheduledTask $UpdateCheck -ErrorAction SilentlyContinue }

# Removes the check, when there is one, and only then tells whoever waits for its end.
function Remove-PipeUpdateCheck {
    $check = Get-PipeUpdateCheck
    if (-not $check) { return }
    $check | Unregister-ScheduledTask -Confirm:$false
    try {
        $ended = Open-AdminEvent $check.Description
        [void]$ended.Set()
        $ended.Dispose()
    } catch { Write-Warning "Whoever waits for the end of the update's check was not told: $_" }
}

# Waits for the check to end, when there is one. The event only ends the wait: whether the check has
# ended is whether the task is gone. A task that is there once the event is open sets it later.
function Wait-PipeUpdateCheck {
    $check = Get-PipeUpdateCheck
    if (-not $check) { return }
    $ended = Open-AdminEvent $check.Description
    try { Start-ScheduledTask $UpdateCheck }  # does nothing when it runs already
    catch { if (Get-PipeUpdateCheck) { throw } else { return } }
    Write-Host "Checking for $UpdateCheckSeconds s that the new program reaches the hub and does not crash; the check goes on by itself if this is closed."
    [void]$ended.WaitOne(($UpdateCheckSeconds + 90) * 1000)
    if (Get-PipeUpdateCheck) { throw "The check of the update did not end; it runs again when Windows starts. See $UpdateLog." }
}

# The task's whole work: keeps the new program or puts the one at $Old back, once, and ends the
# check. With nothing at $Old there is nothing to go back to: it was put back already, or an older
# release's installer, which knows no check, took over. A failure leaves the task, which so tries
# again when Windows starts.
function Complete-PipeUpdate([string] $Old, [long] $LogStart, [int] $Seconds) {
    try {
        $fault = if (Test-Path -LiteralPath $Old) { Get-PipeUpdateFault $LogStart $Seconds }
        if (-not (Test-Path -LiteralPath $Old)) { Write-UpdateLog 'The update was not checked: the earlier program is gone.' }
        elseif ($fault) { Restore-PipeProgram $Old $fault }
        else { Write-UpdateLog 'The update was kept: the new program reached the hub and did not crash.' }
        Remove-AsidePipeProgram
        Remove-PipeUpdateCheck
    } catch {
        Write-UpdateLog "The check of the update failed: $(Get-ErrorReason $_)"
        throw
    }
}

# Puts the program at $Old back in the service's place, the new one aside, gives the service the
# old one's registration and starts it. The files change places before the service is stopped, so
# a restart by Windows after a crash finds the old one, whenever it comes.
function Restore-PipeProgram([string] $Old, [string] $Reason) {
    [void](Move-PipeProgramAside)
    Move-Item -LiteralPath $Old $PipeProgram
    try { Invoke-Checked $PipeProgram @('service', 'configure', '--config', $PipeConfig) }
    catch { Write-Warning "The service keeps the new program's registration: $_" }  # before v0.8.8
    Stop-PipeService
    Start-Service $PipeService
    Write-UpdateLog "${UpdateUndone}: $Reason. The earlier program was put back and runs again."
}

function Write-UpdateLog([string] $Text) {
    Add-Content -LiteralPath $UpdateLog "$(Get-Date -Format 'yyyy/MM/dd HH:mm:ss') $Text" -Encoding UTF8
}
