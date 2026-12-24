# Whether the service that runs now has read this PC's config as it is now. Follows
# install/pipe.ps1, whose names it uses.
$service = Get-CimInstance Win32_Service -Filter "Name = '$PipeService'"
@{
    applied = (Get-Process -Id $service.ProcessId).StartTime -gt (Get-Item $PipeConfig).LastWriteTime
} | ConvertTo-Json -Compress
