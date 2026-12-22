# The SHA-256 of the first $Count bytes of the file $Path (all of it when $Count is -1), as
# pump.py's sha has it; $null when there is no such file. Others may be writing the file.
function Get-MeshLessSha([string]$Path, [long]$Count) {
  if (-not [IO.File]::Exists($Path)) { return $null }
  $file = [IO.File]::Open($Path, 'Open', 'Read', 'ReadWrite, Delete')
  try {
    $left = if ($Count -lt 0) { $file.Length } else { $Count }
    $sha = [Security.Cryptography.SHA256]::Create()
    $block = New-Object byte[] 4194304
    while ($left -gt 0 -and ($read = $file.Read($block, 0, [Math]::Min([long]$block.Length, $left))) -gt 0) {
      [void]$sha.TransformBlock($block, 0, $read, $null, 0)
      $left -= $read
    }
    [void]$sha.TransformFinalBlock($block, 0, 0)
    [BitConverter]::ToString($sha.Hash).Replace('-', '').ToLower()
  } finally { $file.Dispose() }
}
