# The launch line sshd runs (__init__.py). Windows' sshd puts every command in a job that ends all
# its processes when the command ends, so a program a command left running on purpose
# (Start-Process) died with it (measured 2026-12-16; the job's flags are 0x2800). That job allows
# breakaway, so the runner is started outside it, on this same stdin, stdout and stderr, and this
# process only waits for it and passes its exit code on.
$mbType = [AppDomain]::CurrentDomain.DefineDynamicAssembly((New-Object Reflection.AssemblyName 'MeshBoot'), 'Run').DefineDynamicModule('MeshBoot').DefineType('MeshBoot', 'Public, Class')
foreach ($mbFn in @(
    @('CreateProcessW', [bool], @([string], [Text.StringBuilder], [IntPtr], [IntPtr], [bool], [uint32], [IntPtr], [IntPtr], [byte[]], [byte[]])),
    @('GetStdHandle', [IntPtr], @([int])),
    @('SetHandleInformation', [bool], @([IntPtr], [uint32], [uint32])),
    @('WaitForSingleObject', [uint32], @([IntPtr], [uint32])),
    @('GetExitCodeProcess', [bool], @([IntPtr], [uint32].MakeByRefType())))) {
  $mbType.DefinePInvokeMethod($mbFn[0], 'kernel32.dll', 'Public, Static, PinvokeImpl', 'Standard', $mbFn[1], [Type[]]$mbFn[2], 'Winapi', 'Unicode').SetImplementationFlags('PreserveSig')
}
$mb = $mbType.CreateType()
# STARTUPINFOW on 64-bit Windows: 104 bytes, dwFlags at 60, the three std handles from 80.
$si = New-Object byte[] 104
[BitConverter]::GetBytes([int]104).CopyTo($si, 0)
[BitConverter]::GetBytes([int]0x100).CopyTo($si, 60)
foreach ($i in 0..2) {
  $h = $mb::GetStdHandle(-10 - $i)
  [void]$mb::SetHandleInformation($h, 1, 1)
  [BitConverter]::GetBytes($h.ToInt64()).CopyTo($si, 80 + 8 * $i)
}
$pi = New-Object byte[] 24
# The folder is an IntPtr, so null reaches Windows: PowerShell turns a null [string] into "",
# which CreateProcessW refuses as an invalid name (error 123).
$exe = "$PSHOME\powershell.exe"
# Without breakaway, where a job does not allow it, the runner still runs; only what a command
# leaves running then ends with it.
$started = $false
foreach ($flags in @(0x01000000, 0)) {
  if ($mb::CreateProcessW($exe, (New-Object Text.StringBuilder '__CHILD__'), [IntPtr]::Zero, [IntPtr]::Zero, $true, $flags, [IntPtr]::Zero, [IntPtr]::Zero, $si, $pi)) { $started = $true; break }
}
if (-not $started) { [Console]::Error.WriteLine('meshless: could not start the runner'); exit 1 }
$proc = [IntPtr][BitConverter]::ToInt64($pi, 0)
[void]$mb::WaitForSingleObject($proc, [uint32]::MaxValue)
$code = [uint32]0
[void]$mb::GetExitCodeProcess($proc, [ref]$code)
exit [BitConverter]::ToInt32([BitConverter]::GetBytes($code), 0)
