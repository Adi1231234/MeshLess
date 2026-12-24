# Judges the program an update put in place (swap.ps1): whether it crashes, and whether it reaches
# the hub. The names and paths are pipe.ps1's and swap.ps1's.

# Watches the new program for $Seconds and answers what is wrong with it, or nothing. It looks for
# a crash every 2 s: Windows restarts a crashed service after 5 s (pipe/internal/svc), so none falls
# between two looks. Until the service was seen running, an exit code is what the earlier program
# left. One never seen running does not work, though it may have reached the hub: before Windows was
# restarted, and this check with it. Reaching the hub counts only at the end, so the log is read once,
# then.
function Get-PipeUpdateFault([long] $LogStart, [int] $Seconds) {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $ran = $false
    while ($clock.Elapsed.TotalSeconds -lt $Seconds) {
        $service = Get-CimInstance Win32_Service -Filter "Name = '$PipeService'"
        if ($service.State -eq 'Running') { $ran = $true }
        # ERROR_SERVICE_SPECIFIC_ERROR, ERROR_PROCESS_ABORTED; a service someone stops ends with 0.
        if ($ran -and $service.State -eq 'Stopped' -and $service.ExitCode -in 1066, 1067) { return 'the new program crashed' }
        Start-Sleep -Seconds 2
    }
    if (-not $ran) { return "the new program did not run within $Seconds s" }
    if (-not (Test-PipeReachedHub $LogStart)) { "the new program did not reach the hub within $Seconds s" }
}

# Has the service logged since $LogStart that the hub took it, as a device or as a PC that asks to
# join (pipe/internal/serve)? A log shorter than that was begun anew, so all of it is since then, and
# so is the end of the one before it: the program renames a full log (pipe/internal/svc).
function Test-PipeReachedHub([long] $LogStart) {
    $log = Get-Item -LiteralPath $PipeLog -ErrorAction SilentlyContinue
    if ($log.Length -lt $LogStart) {
        $before = Get-ChildItem -LiteralPath $MeshLessData -Filter 'pipe-*.log' | Sort-Object Name | Select-Object -Last 1
        if ($before -and (Test-HubInLog $before.FullName $LogStart)) { return $true }
        $LogStart = 0
    }
    [bool]$log -and (Test-HubInLog $PipeLog $LogStart)
}

function Test-HubInLog([string] $Path, [long] $Start) {
    $file = [IO.File]::Open($Path, 'Open', 'Read', 'ReadWrite, Delete')
    try {
        [void]$file.Seek($Start, 'Begin')
        [IO.StreamReader]::new($file).ReadToEnd() -match ' hub: (connected as|asked to join as request) '
    } finally { $file.Dispose() }
}
