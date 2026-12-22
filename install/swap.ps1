# An update: the service's program replaced by a new one that has to prove itself. The old program
# is put aside, the new one takes its name, gives the service that is there its own registration
# (start type, recovery, description, dependencies), and the service starts it. Then a scheduled
# task, which outlives the install that made it, watches the new one and puts the old one back when
# it does not reach the hub or crashes (README.md, "An update that does not work"). The names and
# paths are pipe.ps1's; stopping the service and putting its program aside are service.ps1's.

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
# ended. The service is stopped now: what its log gains from here on is the new program's.
function Register-PipeUpdateCheck([string] $Old) {
    $log = Get-Item -LiteralPath $PipeLog -ErrorAction SilentlyContinue
    $logStart = if ($log) { $log.Length } else { 0 }
    $load = ('lib', 'pipe', 'service', 'swap' | ForEach-Object { ". '$PipeHome\$_.ps1'" }) -join '; '
    $command = "`$ErrorActionPreference = 'Stop'; $load; Complete-PipeUpdate '$Old' $logStart $UpdateCheckSeconds"
    $action = New-ScheduledTaskAction -Execute "$PSHOME\powershell.exe" -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -Command `"$command`""
    # By default a task does not start, and is stopped, on a laptop that runs on its battery.
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask $UpdateCheck -Action $action -Trigger (New-ScheduledTaskTrigger -AtStartup) -Settings $settings -User 'SYSTEM' -RunLevel Highest -Force | Start-ScheduledTask
}

function Get-PipeUpdateCheck { Get-ScheduledTask $UpdateCheck -ErrorAction SilentlyContinue }

function Remove-PipeUpdateCheck { Get-PipeUpdateCheck | Unregister-ScheduledTask -Confirm:$false }

# Waits for the check to end, when there is one: the task removes itself then.
function Wait-PipeUpdateCheck {
    if (-not (Get-PipeUpdateCheck)) { return }
    Start-ScheduledTask $UpdateCheck  # does nothing when it runs already
    Write-Host "Checking for $UpdateCheckSeconds s that the new program reaches the hub and does not crash; the check goes on by itself if this is closed."
    $clock = [Diagnostics.Stopwatch]::StartNew()
    while (Get-PipeUpdateCheck) {
        if ($clock.Elapsed.TotalSeconds -gt $UpdateCheckSeconds + 90) {
            throw "The check of the update did not end; it runs again when Windows starts. See $UpdateLog."
        }
        Start-Sleep -Seconds 2
    }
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

# Watches the new program for $Seconds and answers what is wrong with it, or nothing. It looks
# every 2 s: the program tells that it reached the hub only by a line in its log. Windows restarts
# a crashed service after 5 s (pipe/internal/svc), so no crash falls between two looks. Until the
# service was seen running, an exit code is what the earlier program left.
function Get-PipeUpdateFault([long] $LogStart, [int] $Seconds) {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $ran = $reached = $false
    while ($clock.Elapsed.TotalSeconds -lt $Seconds) {
        $service = Get-CimInstance Win32_Service -Filter "Name = '$PipeService'"
        if ($service.State -eq 'Running') { $ran = $true }
        # ERROR_SERVICE_SPECIFIC_ERROR, ERROR_PROCESS_ABORTED; a service someone stops ends with 0.
        if ($ran -and $service.State -eq 'Stopped' -and $service.ExitCode -in 1066, 1067) { return 'the new program crashed' }
        if (-not $reached) { $reached = Test-PipeReachedHub $LogStart }
        Start-Sleep -Seconds 2
    }
    if (-not $reached) { "the new program did not reach the hub within $Seconds s" }
}

# Has the service logged since $LogStart that the hub took it, as a device or as a PC that asks to
# join (pipe/internal/serve)? A log shorter than that was begun anew, so all of it is since then.
function Test-PipeReachedHub([long] $LogStart) {
    if (-not (Test-Path -LiteralPath $PipeLog)) { return $false }
    $file = [IO.File]::Open($PipeLog, 'Open', 'Read', 'ReadWrite, Delete')
    try {
        if ($file.Length -ge $LogStart) { [void]$file.Seek($LogStart, 'Begin') }
        [IO.StreamReader]::new($file).ReadToEnd() -match ' hub: (connected as|asked to join as request) '
    } finally { $file.Dispose() }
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
