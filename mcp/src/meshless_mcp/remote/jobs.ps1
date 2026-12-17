# Windows job objects from PowerShell 5.1, and the few other Windows calls the runner makes. A job
# is a group of processes: a child joins its parent's job, and with kill-on-close Windows ends
# every process in it once the last handle to the job closes. The P/Invoke methods are emitted
# into a dynamic assembly: Add-Type would run the C# compiler, ~100 ms and 9 MB each time.
if (-not ('MeshLess.Native' -as [type])) {
  $meshlessType = [AppDomain]::CurrentDomain.DefineDynamicAssembly((New-Object Reflection.AssemblyName 'MeshLess.Native'), 'Run').DefineDynamicModule('MeshLess.Native').DefineType('MeshLess.Native', 'Public, Class')
  foreach ($meshlessFn in @(
      @('CreateJobObjectW', [IntPtr], @([IntPtr], [IntPtr])),
      @('AssignProcessToJobObject', [bool], @([IntPtr], [IntPtr])),
      @('SetInformationJobObject', [bool], @([IntPtr], [int], [byte[]], [int])),
      @('QueryInformationJobObject', [bool], @([IntPtr], [int], [byte[]], [int], [IntPtr])),
      @('TerminateJobObject', [bool], @([IntPtr], [uint32])),
      @('TerminateProcess', [bool], @([IntPtr], [uint32])),
      @('GetCurrentProcess', [IntPtr], @()),
      @('GetStdHandle', [IntPtr], @([int])),
      @('SetStdHandle', [bool], @([int], [IntPtr])))) {
    # PreserveSig: without it a return value is read as an HRESULT, and GetCurrentProcess's -1
    # ends the script with no error shown.
    $meshlessType.DefinePInvokeMethod($meshlessFn[0], 'kernel32.dll', 'Public, Static, PinvokeImpl', 'Standard', $meshlessFn[1], [Type[]]$meshlessFn[2], 'Winapi', 'Unicode').SetImplementationFlags('PreserveSig')
  }
  [void]$meshlessType.CreateType()
}

# Kill-on-close on or off. Off releases what is in the job: it outlives the handle. Breakaway
# stays allowed, so a program that asks to start outside any job still starts.
function Set-MeshLessJobKill([IntPtr]$Job, [bool]$Kill) {
  $info = New-Object byte[] 144
  [BitConverter]::GetBytes([uint32]$(if ($Kill) { 0x2800 } else { 0x800 })).CopyTo($info, 16)
  if (-not [MeshLess.Native]::SetInformationJobObject($Job, 9, $info, 144)) { throw "could not set the job's limits" }
}

# A new kill-on-close job that this process, and so everything it starts from now on, is in.
function Enter-MeshLessJob {
  $job = [MeshLess.Native]::CreateJobObjectW([IntPtr]::Zero, [IntPtr]::Zero)
  if ($job -eq [IntPtr]::Zero) { throw 'could not create a job object' }
  Set-MeshLessJobKill $job $true
  if (-not [MeshLess.Native]::AssignProcessToJobObject($job, [MeshLess.Native]::GetCurrentProcess())) { throw 'could not join the job' }
  $job
}

# How many processes are in the job now, this one included.
function Get-MeshLessJobCount([IntPtr]$Job) {
  $info = New-Object byte[] 48
  if (-not [MeshLess.Native]::QueryInformationJobObject($Job, 1, $info, 48, [IntPtr]::Zero)) { throw 'could not read the job' }
  [BitConverter]::ToUInt32($info, 40)
}
