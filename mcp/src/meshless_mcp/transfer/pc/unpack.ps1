# After a packed upload (up.py): the gzip part unpacked into the part beside it, which must come
# out $job.size bytes long. GZipStream checks the CRC-32 the gzip end holds. The gzip part goes
# either way: one that does not unpack is no start for another try.
try {
  $in = [IO.File]::OpenRead($job.packed)
  try {
    $out = [IO.File]::Create($job.part)
    try {
      (New-Object IO.Compression.GZipStream $in, ([IO.Compression.CompressionMode]::Decompress)).CopyTo($out)
    } finally { $out.Dispose() }
  } finally { $in.Dispose() }
} finally { [IO.File]::Delete($job.packed) }
$size = (New-Object IO.FileInfo $job.part).Length
if ($size -ne $job.size) { throw "$($job.packed) unpacked to $size bytes, not $($job.size)" }
'{}'
