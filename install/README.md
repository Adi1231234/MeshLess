# install: set up one Windows PC

Run once per PC, as administrator. Running it again updates the pipe and repairs the setup.

```
powershell -NoProfile -ExecutionPolicy Bypass -File install.ps1 `
  -Hub https://hub.example.workers.dev -DeviceId pc-1 -DeviceToken <token> `
  -AdminKey "ssh-ed25519 AAAA... operator"
```

Get the device token by enrolling the PC in the hub first (`POST /api/devices`, see
`worker/README.md`). `-PipeExe <path>` installs a local build instead of the latest release.

## From the site, in one file

The site's "add a PC" button downloads `MeshLess-<id>.ps1`, made by the hub: the PC's values,
these scripts as the hub was deployed with them, then `from-site.ps1`, which asks for
administrator rights (`Start-Process -Verb RunAs`, its window stays open) and runs `install.ps1`
from a temporary folder. On the new PC, Win+R and:

```
powershell -ExecutionPolicy Bypass -File "%USERPROFILE%\Downloads\MeshLess-pc-1.ps1"
```

`-ExecutionPolicy Bypass` because Windows runs no downloaded script otherwise: the default policy
on Windows client is `Restricted`, `RemoteSigned` refuses unsigned scripts from the internet, and
"Run with PowerShell" runs `powershell.exe -file "%1"`, subject to the policy
([about_Execution_Policies](https://learn.microsoft.com/powershell/module/microsoft.powershell.core/about/about_execution_policies),
[about_Run_With_PowerShell](https://learn.microsoft.com/powershell/module/microsoft.powershell.core/about/about_run_with_powershell)).
A Group Policy "Turn on Script Execution" still wins over it. The file holds the PC's token:
delete it after installing.

## What it does

- `sas.ps1`: lets services press Ctrl+Alt+Del (the `SoftwareSASGeneration` policy), so the
  screen can open the sign-in box on the lock screen.
- `pipe.ps1`: `MeshLess-pipe` as a SYSTEM service that starts with Windows, with its config
  and SSH host key in `%ProgramData%\MeshLess`, readable only by SYSTEM and administrators.
  `-AdminKey` goes into that config: the only key its SSH server accepts. Commands run as SYSTEM.

No account is created, and nothing else is installed: no VNC server, and not Windows' own
OpenSSH Server. The screen is inside `MeshLess-pipe` too.

## Remove

From the site: "remove" on the PC's card. The hub tells the PC (at once, or when it next
connects), and the service starts `uninstall.ps1`, which the installer keeps beside the program
(`C:\Program Files\MeshLess`, with `lib.ps1` and `pipe.ps1`), in a process of its own. Its output
goes to `MeshLess-uninstall.log` in the system's temporary folder.

At the PC: `uninstall.ps1`, as administrator, not through a MeshLess command (the command would
end with the service that runs it). The site then shows the PC as uninstalled, with the time,
until it is removed from the list there.

Either way, `uninstall.ps1` first tells the hub (`MeshLess-pipe report-uninstall`, 5 s at most),
then removes the service, its program and its data. When the hub cannot be reached it goes on:
the site then shows the PC as not connected (or still "removing", when the site asked), until
it is removed from the list.

A PC installed before the uninstaller was kept beside the program has no `uninstall.ps1` there:
run the installer again (it updates the pipe too) before removing it from the site.
