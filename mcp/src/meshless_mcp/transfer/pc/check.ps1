# Before an upload (up.py): whether the target already holds the file, by its SHA-256 $job.sha
# (sent only when the sizes match), and the SHA-256 of the first $job.count bytes of the part a
# cut upload left.
@{
  same = [bool]($job.sha -and (Get-MeshLessSha $job.target -1) -eq $job.sha)
  prefix = if ($job.count) { Get-MeshLessSha $job.part $job.count }
} | ConvertTo-Json -Compress
