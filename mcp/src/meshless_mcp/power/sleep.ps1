# Puts the PC to sleep 5 seconds from now; programs stay open. Sleep, never hibernation: powrprof's
# SetSuspendState with bHibernate false. `rundll32 powrprof.dll,SetSuspendState` hands it rundll32's
# own arguments instead, and so hibernates wherever hibernation is on. SetSuspendState returns only
# once the PC wakes, so it runs in a PowerShell of its own and this command ends first, as
# shutdown.exe /t 5 does; a command that ended leaves what it started running (sshd/cut.go).
$meshlessPower = {
  $type = [AppDomain]::CurrentDomain.DefineDynamicAssembly((New-Object Reflection.AssemblyName 'MeshLessPower'), 'Run').DefineDynamicModule('MeshLessPower').DefineType('MeshLessPower', 'Public, Class')
  # BOOLEAN is one byte, so [byte], not [bool] (four, as BOOL).
  foreach ($fn in @(
      @('powrprof.dll', 'IsPwrSuspendAllowed', [byte], @()),
      @('powrprof.dll', 'SetSuspendState', [byte], @([byte], [byte], [byte])),
      @('ntdll.dll', 'RtlAdjustPrivilege', [int], @([int], [byte], [byte], [byte].MakeByRefType())))) {
    $type.DefinePInvokeMethod($fn[1], $fn[0], 'Public, Static, PinvokeImpl', 'Standard', $fn[2], [Type[]]$fn[3], 'Winapi', 'Unicode').SetImplementationFlags('PreserveSig')
  }
  $power = $type.CreateType()
  # SYSTEM holds SeShutdownPrivilege (19) but disabled, and SetSuspendState needs it enabled.
  $was = [byte]0
  if ($power::RtlAdjustPrivilege(19, 1, 0, [ref]$was) -ne 0) { throw 'could not enable the shutdown privilege' }
  $power
}
$power = & $meshlessPower
if ($power::IsPwrSuspendAllowed() -eq 0) { throw 'this PC cannot sleep: powercfg /a tells why' }
$sleeper = "Start-Sleep -Seconds 5`n`$power = & {$meshlessPower}`n[void]`$power::SetSuspendState(0, 0, 0)"
Start-Process powershell.exe -WindowStyle Hidden -ArgumentList '-NoProfile', '-NonInteractive', '-EncodedCommand', ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($sleeper)))
