# install: set up one Windows PC

Run as administrator. The first time it needs the PC's values:

```
powershell -NoProfile -ExecutionPolicy Bypass -File install.ps1 `
  -Hub https://hub.example.workers.dev -DeviceId pc-1 -DeviceToken <token> `
  -AdminKey "ssh-ed25519 AAAA... operator"
```

Get the device token by enrolling the PC in the hub first (`POST /api/devices`, see
`worker/README.md`). Without `-DeviceId` and `-DeviceToken` (only `-Hub`, and `-AdminKey`), the
install finishes at once and the PC asks the hub to join; approve it on the site
(`docs/protocol.md`, "Adding a PC by approval"). A device with a token moves to its device key by
itself, and `pipe.json` then has no token.

> **Warning:** Windows writes the whole command line of every PowerShell start, the token in it,
> into the "Windows PowerShell" event log (events 400, 403 and 600), which every signed-in user
> can read (`docs/findings.md`). Add a PC with the site's installer below, which carries a
> one-time code instead of the token; keep this form for repairs, where `pipe.json` already has
> the token and `-DeviceToken` is left out.

Running it again updates the pipe and repairs the setup: a value not given
is kept from `pipe.json`, and `-AdminKey` is added to the keys already there (remove one by
editing that file); from PowerShell it also takes several, `-AdminKey 'ssh-ed25519 ...', '...'`. `-Version v0.8.4` installs that release instead of the latest; `-PipeExe
<path>` installs a local build. `tools/rollout/` runs it on PCs that already have MeshLess.

## From the site, in one file

The site's "add a PC" button downloads `MeshLess-setup.ps1`, made by the hub (`INSTALLER`
`approval`, `worker/wrangler.jsonc`): no secret, only the hub's address and the operators' keys,
these scripts and `from-site.ps1`, which asks for administrator rights as below and runs
`install.ps1`. The install finishes at once and the PC asks to join; approve it on the site
(`docs/protocol.md`, "Adding a PC by approval"). The window closes when done, and stays open
until Enter after a failure.

A hub whose `INSTALLER` is `code` hands out `MeshLess-<id>.ps1` instead: the PC's values,
these scripts as the hub was deployed with them, then `from-site.ps1`, which asks for
administrator rights (`Start-Process -Verb RunAs`, its window stays open; the administrator's
process runs a copy of the file in the user's temporary folder, as it may not see the drive the
file is on, such as a mapped network drive), trades the file's
one-time code for the PC's token (`worker/README.md`; the hub gives it once) and runs
`install.ps1` from a temporary folder. It installs the latest release. Chrome holds the download back as a dangerous file type
until the person chooses to keep it (`docs/findings.md`); the dialog says so. On the new PC, Win+R
and:

```
powershell -ExecutionPolicy Bypass -File "%USERPROFILE%\Downloads\MeshLess-setup.ps1"
```

`-ExecutionPolicy Bypass` because Windows runs no downloaded script otherwise: the default policy
on Windows client is `Restricted`, `RemoteSigned` refuses unsigned scripts from the internet, and
"Run with PowerShell" runs `powershell.exe -file "%1"`, subject to the policy
([about_Execution_Policies](https://learn.microsoft.com/powershell/module/microsoft.powershell.core/about/about_execution_policies),
[about_Run_With_PowerShell](https://learn.microsoft.com/powershell/module/microsoft.powershell.core/about/about_run_with_powershell)).
A Group Policy "Turn on Script Execution" still wins over it. The file deletes itself once the
install succeeded (by the path it was started from, a mapped drive's by the share's name;
PowerShell has read the whole file by then), and the copy is deleted either way. After a
failure it stays, to be run again: the install keeps the token in `pipe.json` first, which a
second run uses. When the code was used and this PC kept no token, the file says so; delete the
PC on the site and add it again for a new file.

Every install checks the downloaded `MeshLess-pipe.exe` against the SHA-256 GitHub publishes for
that release's asset (`release.ps1`) and refuses it when they differ or the digest cannot be
read. The program is not code-signed.

## What it does

- `sas.ps1`: lets services press Ctrl+Alt+Del (the `SoftwareSASGeneration` policy), so the
  screen can open the sign-in box on the lock screen.
- `release.ps1`: the release's `MeshLess-pipe.exe`, checked against GitHub's digest of it.
- `swap.ps1`: an update renames the running `MeshLess-pipe.exe` aside (Windows allows that, not
  overwriting it), puts the new one in its name, has it give the service that is there its own
  registration (`service configure`: start type, recovery, description, dependencies, in place,
  the service is never deleted) and restarts the service. A change to the registration
  (`pipe/internal/svc`) so reaches every PC on its next update. When the old one cannot be
  renamed or the new one cannot configure the service or does not start, the old one runs again
  and the install fails with the reason: the PC never drops off MeshLess. The renamed one is
  deleted then, or, while a process still runs it, by the next install. Releases before v0.8.8
  have no `service configure`: to go back to one, run that release's own installer
  (`tools/rollout/` with `--ref`).
- `service.ps1`: registers the service on a first install and removes it on uninstall. A service
  Windows has marked for deletion (deleted while a program such as the Services window has it
  open) cannot be started or made again: the installer stops it so Windows can finish, and when
  it is still there says what to close, or to restart.
- `pipe.ps1`: `MeshLess-pipe` as a SYSTEM service that starts with Windows, with its config
  (`pipe.json`), device key and SSH host key in `%ProgramData%\MeshLess`, readable only by SYSTEM and
  administrators. The keys in `admin_keys` are the only ones its SSH server accepts.
  It stops when that folder, or anything in it, is owned by anyone but SYSTEM or the
  Administrators group: a user may have made it first, and an owner can always open it up again.
- Run it in 64-bit Windows PowerShell; the (x86) one is refused (`docs/findings.md`).

No account is created, and nothing else is installed: no VNC server, and not Windows' own
OpenSSH Server. The screen is inside `MeshLess-pipe` too.

## Remove

From the site: "remove" on the PC's card (`worker/README.md`). The service then starts
`uninstall.ps1`, which the installer keeps beside the program (`C:\Program Files\MeshLess`, with
`lib.ps1`, `pipe.ps1` and `service.ps1`), in a process of its own; its output goes to
`uninstall.log` in a new folder `MeshLess-uninstall-<random>` of the system's temporary folder
(`C:\Windows\SystemTemp` on Windows 11), which only administrators may open.

At the PC, in a terminal opened as administrator, not through a MeshLess command (the command
would end with the service that runs it):

```
powershell -ExecutionPolicy Bypass -File "C:\Program Files\MeshLess\uninstall.ps1"
```

`-ExecutionPolicy Bypass` for the same reason as above: under Windows' default policy `&
'...\uninstall.ps1'` stops with "running scripts is disabled on this system".

Either way, `uninstall.ps1` first tells the hub (`MeshLess-pipe report-uninstall`, 5 s at most),
so the site shows the PC as uninstalled, then removes the service, its program and its data.
When the hub cannot be reached it goes on, and the site shows the PC as not connected (or still
"removing") until it is deleted from the list. The Ctrl+Alt+Del policy stays: other programs may
rely on it.
