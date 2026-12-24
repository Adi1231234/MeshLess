# The keys this PC's config lets in over SSH, and whether the service that runs now has read them.
# Follows install/pipe.ps1, whose names it uses.
$service = Get-CimInstance Win32_Service -Filter "Name = '$PipeService'"
@{
    keys = @((Read-PipeConfig).admin_keys)
    applied = (Get-Process -Id $service.ProcessId).StartTime -gt (Get-Item $PipeConfig).LastWriteTime
} | ConvertTo-Json -Compress
