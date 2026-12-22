# Before a download (down.py): whether this machine already holds the file, by its SHA-256
# $job.sha (sent only when the sizes match), else what to fetch: the file, or a gzip copy of it
# when gz.py's rule, $job's sample, least and share, says that saves much. The copy is kept in
# a folder only SYSTEM and administrators can open, under a name its path, size and time make,
# so a cut download finds it again; the MCP deletes it once fetched, and any left two days goes.
# Also the SHA-256 of the first bytes of what to fetch that the part here holds ($job.counts).
$file = New-Object IO.FileInfo $job.source
if ($job.sha -and (Get-MeshLessSha $file.FullName -1) -eq $job.sha) { return '{"same":true}' }

function Test-MeshLessWorth([IO.FileInfo]$File) {
  $taken = 0; $packed = New-Object IO.MemoryStream
  $in = [IO.File]::Open($File.FullName, 'Open', 'Read', 'ReadWrite, Delete')
  try {
    foreach ($at in 0, [Math]::Floor(($File.Length - $job.sample) / 2), ($File.Length - $job.sample)) {
      $block = New-Object byte[] $job.sample
      [void]$in.Seek([Math]::Max([long]0, $at), 'Begin')
      $read = $in.Read($block, 0, $block.Length); $taken += $read
      $zip = New-Object IO.Compression.GZipStream $packed, ([IO.Compression.CompressionLevel]::Optimal), $true
      $zip.Write($block, 0, $read); $zip.Dispose()
    }
  } finally { $in.Dispose() }
  $saving = $File.Length - $File.Length * $packed.Length / [Math]::Max([long]$taken, 1)
  $saving -ge [Math]::Max([long]$job.least, $File.Length * $job.share)
}

function Get-MeshLessPacked([IO.FileInfo]$File) {
  $folder = [IO.Directory]::CreateDirectory((Join-Path $env:ProgramData 'MeshLess\transfers'))
  # One a fetch still holds open stays until a later look.
  Get-ChildItem -LiteralPath $folder.FullName -File |
    Where-Object LastWriteTimeUtc -lt ([DateTime]::UtcNow.AddDays(-2)) |
    Remove-Item -Force -ErrorAction SilentlyContinue
  $name = [Text.Encoding]::UTF8.GetBytes("$($File.FullName)|$($File.Length)|$($File.LastWriteTimeUtc.Ticks)")
  $key = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($name)).Replace('-', '')
  $path = Join-Path $folder.FullName "$($key.Substring(0, 32).ToLower()).gz"
  if (-not [IO.File]::Exists($path)) {
    $part = "$path.$PID.part"
    $in = [IO.File]::Open($File.FullName, 'Open', 'Read', 'ReadWrite, Delete')
    try {
      $out = [IO.File]::Create($part)
      try {
        $zip = New-Object IO.Compression.GZipStream $out, ([IO.Compression.CompressionLevel]::Optimal)
        $in.CopyTo($zip); $zip.Dispose()
      } finally { $out.Dispose() }
    } finally { $in.Dispose() }
    Move-Item -LiteralPath $part $path -Force
  }
  New-Object IO.FileInfo $path
}

$packed = $file.Length -ge $job.least -and (Test-MeshLessWorth $file)
$fetch = if ($packed) { Get-MeshLessPacked $file } else { $file }
$count = if ($packed) { $job.counts.packed } else { $job.counts.raw }
@{
  same = $false; packed = [bool]$packed; fetch = $fetch.FullName; size = $fetch.Length
  prefix = if ($count) { Get-MeshLessSha $fetch.FullName $count }
} | ConvertTo-Json -Compress
