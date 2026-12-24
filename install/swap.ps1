# An update: the service's program and the scripts beside it, one set, replaced by a new one that has to
# prove itself. The old set is put aside, the new one takes its place, gives the service that is there
# its own registration (start type, recovery, description, dependencies), and the service starts it.
# Meanwhile a scheduled task, which outlives the install that made it, watches the new program and puts
# the old set back when it does not reach the hub or crashes (README.md, "An update that does not
# work"). The names, the paths and the update's folder are pipe.ps1's; stopping the service and moving
# a set into place are service.ps1's; judging the new program is watch.ps1's.

$UpdateCheck = 'MeshLess update check'
$UpdateCheckSeconds = 240  # rollout.py allows 600 s for a whole update
$PipeLog = Join-Path $MeshLessData 'pipe.log'
$UpdateLog = Join-Path $MeshLessData 'update.log'
$UpdateUndone = 'The update was undone'

# Puts the new set of $Update in place, starts it and waits for its check. Whatever goes wrong, the old
# set is put back and this fails with the reason. The check starts before anything changes place, so
# from then on it undoes this if this dies.
function Update-PipeProgram([string] $Update) {
    Stop-PipeService
    $isUpdate = Test-Path -LiteralPath $PipeProgram  # not the repair of an install that lost its program
    try {
        if ($isUpdate) { Register-PipeUpdateCheck $Update }
        Move-PipeSet "$Update\new" "$Update\old"
        Invoke-Checked $PipeProgram @('service', 'configure', '--config', $PipeConfig)
        Start-Service $PipeService
    } catch {
        if (-not $isUpdate) { throw }
        $failure = Get-ErrorReason $_
        Get-PipeUpdateCheck | Stop-ScheduledTask
        Restore-PipeSet $Update "the new program did not take over ($failure)"
        Remove-PipeUpdateCheck
        throw "The new program did not take over ($failure), so the earlier one was put back and runs again."
    }
    if (-not $isUpdate) { return }
    Wait-PipeUpdateCheck
    $verdict = Get-Content -LiteralPath $UpdateLog -Tail 1
    if ($verdict -like "*$UpdateUndone*") { throw $verdict }
}

# Starts the check of the program that is about to take over. The task runs as SYSTEM, with no window,
# from the new set's own copy of the scripts, which nothing changes while it is needed; Windows starts it
# again as it starts, for a PC restarted before the check ended. The service is stopped now: what its log
# gains from here on is the new program's. The task's description names the event that tells its end: a
# new name each time, since any user who knew it could make an event of that name first.
function Register-PipeUpdateCheck([string] $Update) {
    $log = Get-Item -LiteralPath $PipeLog -ErrorAction SilentlyContinue
    $logStart = if ($log) { $log.Length } else { 0 }
    $load = ('lib', 'pipe', 'service', 'swap', 'watch' | ForEach-Object { ". '$Update\new\$_.ps1'" }) -join '; '
    $command = "`$ErrorActionPreference = 'Stop'; $load; Complete-PipeUpdate '$Update' $logStart $UpdateCheckSeconds"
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

# The task's whole work: keeps the new set or puts the old one back, once, and ends the check. The old
# program still in $Update says that its set is not in place, and no program in place that a move of the
# two sets was cut short (Move-PipeSet). A failure leaves the task, which so tries again when Windows
# starts.
function Complete-PipeUpdate([string] $Update, [long] $LogStart, [int] $Seconds) {
    try {
        $fault = Get-PipeUpdateFault $LogStart $Seconds
        if (-not (Test-Path -LiteralPath $PipeProgram)) { $fault = 'it was cut short' }
        if (-not (Test-OldSetAside $Update)) {
            Start-Service $PipeService
            Write-UpdateLog 'The update was not checked: no earlier program was put aside.'
        }
        elseif ($fault) { Restore-PipeSet $Update $fault }
        else { Write-UpdateLog 'The update was kept: the new program reached the hub and did not crash.' }
        Remove-PipeUpdate
        Remove-PipeUpdateCheck
    } catch {
        Write-UpdateLog "The check of the update failed: $(Get-ErrorReason $_)"
        throw
    }
}

function Test-OldSetAside([string] $Update) {
    Test-Path -LiteralPath (Join-Path "$Update\old" (Split-Path $PipeProgram -Leaf))
}

# Puts the old set of $Update back, when it was put aside, gives the service its registration and starts
# it. The files change places before the service is stopped, so a restart by Windows after a crash finds
# the old program. A script that some program holds open does not keep the PC from its old program.
function Restore-PipeSet([string] $Update, [string] $Reason) {
    if (Test-OldSetAside $Update) {
        Move-PipeSet "$Update\old" "$Update\new" 'Continue' 2>&1 | ForEach-Object { Write-UpdateLog "While putting the scripts back: $_" }
    }
    try { Invoke-Checked $PipeProgram @('service', 'configure', '--config', $PipeConfig) }
    catch { Write-Warning "The service keeps the new program's registration: $_" }  # before v0.8.8
    Stop-PipeService
    Start-Service $PipeService
    Write-UpdateLog "${UpdateUndone}: $Reason. The earlier program was put back and runs again."
}

function Write-UpdateLog([string] $Text) {
    Add-Content -LiteralPath $UpdateLog "$(Get-Date -Format 'yyyy/MM/dd HH:mm:ss') $Text" -Encoding UTF8
}
