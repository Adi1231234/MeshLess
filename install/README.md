# install: set up one Windows PC

Run as administrator. The first time it needs the hub's address and the operators' keys:

```
powershell -NoProfile -ExecutionPolicy Bypass -File install.ps1 `
  -Hub https://hub.example.workers.dev -AdminKey "ssh-ed25519 AAAA... operator"
```

The install finishes at once and the PC asks the hub to join; approve it on the site
(`docs/protocol.md`, "Adding a PC by approval"). The hub hands out no device tokens: a PC signs
in with its own device key.

Running it again updates the pipe and repairs the setup: a value not given
is kept from `pipe.json`, and `-AdminKey` is added to the keys already there (`tools/keys/`
removes one); from PowerShell it also takes several, `-AdminKey 'ssh-ed25519 ...', '...'`.
`-Version v0.8.4` installs that release instead of the latest; with `-Sha256` too, the SHA-256
GitHub publishes for its `MeshLess-pipe.exe`, the install does not ask GitHub's API. `-PipeExe
<path>` installs a local build. `tools/rollout/` runs it on PCs that already have MeshLess.

At most 5 PCs behind one public IP address, and 20 in all, can wait for approval at a time; the
hub answers others `429` (`docs/protocol.md`), so approve or refuse some first.

## Which Windows

64-bit (x64) Windows 10 version 1809 or later, Windows 11, or Windows Server 2019 or later.
[Go needs Windows 10 or Server 2016](https://go.dev/wiki/MinimumRequirements#windows); the
terminal needs the
[pseudoconsole](https://learn.microsoft.com/windows/console/createpseudoconsole), which came
with 1809. The scripts need Windows PowerShell 5.1, part of all of these.

## From the site, in one file

The site's "add a PC" button downloads `MeshLess-setup.ps1`, made by the hub: no secret, only
the hub's address and the operators' keys, these scripts as the hub was deployed with them, then
`from-site.ps1`, which asks for administrator rights (`Start-Process -Verb RunAs`; the
administrator's process reads a copy of the file in the user's temporary folder, as it may not see
the drive the file is on, such as a mapped network drive) and runs `install.ps1` from a folder made
for it in `C:\Program Files`. The person's other programs can change neither: the copy runs from
memory, and only if its SHA-256 is the one on the administrator's command line. It installs the
release the hub names in it, the latest when the hub was deployed, by its SHA-256 (`docs/protocol.md`, `POST
/api/installer`). The install finishes at once and the PC asks to join; approve it on the site
(`docs/protocol.md`, "Adding a PC by approval"). The window closes when done, and stays open until
Enter after a failure. Chrome holds the download back as a dangerous
file type until the person chooses to keep it (`docs/findings.md`); the dialog says so. On the
new PC, Win+R and:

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
PowerShell has read the whole file by then), and the copy is deleted as soon as it is read. After a
failure it stays, to be run again.

Every install checks the downloaded `MeshLess-pipe.exe` against the SHA-256 GitHub publishes for
that release's asset (`release.ps1`) and refuses it when they differ or the digest cannot be
read. The digest comes from GitHub's API, which answers 60 calls an hour for one public address
(`docs/findings.md`), or from the caller (`-Sha256`), checked the same. The program must also be MeshLess's own (by
the name Go wrote into it) and signed by MeshLess's publisher, with a certificate of SSL.com that
Windows trusts and a timestamp (`publisher.ps1`). Only the program of v0.8.22, the last unsigned
release, passes without: it is known by its SHA-256, and releases before it no longer install. Last,
it must say it is the version of its release (`trial.ps1`). `-PipeExe`, a file of your own, is only
tried.

The install scripts are not signed: they run with the execution policy `Bypass`, which asks for no
signature. What Smart App Control does with them was not measured.

## What it does

- `sas.ps1`: lets services press Ctrl+Alt+Del (the `SoftwareSASGeneration` policy), so the
  screen can open the sign-in box on the lock screen. It is set last, and the value from before is
  kept in `sas-before.txt` beside `pipe.json`, for the uninstaller to put back.
- `release.ps1`: the release's `MeshLess-pipe.exe`, checked against GitHub's digest of it.
- `publisher.ps1`: its signature, and that it is MeshLess's.
- `trial.ps1`: runs the new program once (`MeshLess-pipe version`) before anything else changes, and
  refuses another version than its release's. When
  Windows blocks it (error 4551), as Smart App Control does with programs that are not signed, the
  install says so and stops; an update leaves the program that runs untouched.
- `undo.ps1`: a first install that fails, or is stopped with Ctrl+C, leaves the PC as it was: it
  removes the service and the files it made, and only those. A key or program from an earlier
  install stays.
- `swap.ps1`: an update replaces `MeshLess-pipe.exe` and the scripts beside it as one set. It works
  in a folder of its own beside them, `update.<random>`: the new set waits in `new`, and the old one
  goes to `old`, the program by a move (Windows allows that of a running one, not overwriting it).
  The new program then gives the service that is there its own registration (`service configure`:
  start type, recovery, description, dependencies, in place, the service is never deleted) and the
  service starts it. A change to the registration (`pipe/internal/svc`) so reaches every PC on its
  next update. An update that does not work is undone (below). The folder is deleted at the end, or,
  while a process still runs a program in it, by the next install. The service is stopped before the
  move and again after it, since Windows may start a program that crashed less than 5 s ago again in
  between (`docs/findings.md`). Releases before v0.8.8 have no
  `service configure`: to go back to one, run that release's own installer (`tools/rollout/` with
  `--version`).
- `watch.ps1`: judges the new program of an update, whether it crashes and whether it reaches the
  hub (below).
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

## An update that does not work

When a file cannot be replaced, or the new program cannot configure the service or does not start,
the installer itself puts the old set back: the program, every script that was beside it, and the
service's registration. For what shows only later, it registers a scheduled task (`MeshLess update
check`, SYSTEM, no window) before the first file changes place. The task needs neither the installer
nor the connection that started the update, runs the scripts in the update's own folder, and starts
again with Windows when the PC restarts meanwhile. It watches the new program for 4 minutes and puts
the old set back when

- the program crashed (the service stopped with an error; one a person stops does not count). It
  looks for that every 2 s and goes back at once; or
- the service never ran in the 4 minutes: after a restart of the PC, a program that had reached the
  hub may no longer start; or
- `pipe.log`, read once at the end of the 4 minutes, does not say that the hub took the PC
  (`hub: connected as ...`, or `hub: asked to join as request ...`); or
- there is no program: the installer, or an earlier going back, was cut short. The program leaves
  first and comes last, so one in place always has its own scripts beside it, and the old one still
  in the update's folder says that the old set is not in place.

It then deletes the other set and itself, so it goes back once at most. When the hub or the
internet is down for both programs, the old one stays until the next update. The installer waits
for the check to end, at most 90 s longer than the check takes, and fails when the update was undone
or the check did not end; closing it changes nothing. The task ends that wait with a named event,
which only SYSTEM and administrators may set and which carries no result: the installer looks
itself whether the task is gone, and takes the verdict from the last line of
`%ProgramData%\MeshLess\update.log`. A program that breaks only after the 4 minutes,
or stays connected to the hub but cannot be used, is not noticed.

`tests/` runs all this in CI on a real service with a fake program; it refuses to run elsewhere.

## Remove

From the site: "remove" on the PC's card (`worker/README.md`). The service then starts
`uninstall.ps1`, which the installer keeps beside the program (`C:\Program Files\MeshLess`, with
the scripts it needs), in a process of its own; its output goes to
`uninstall.log` in a new folder `MeshLess-uninstall-<random>` of the system's temporary folder
(`C:\Windows\SystemTemp` on Windows 11), which only administrators may open.

At the PC, in a terminal opened as administrator, not through a MeshLess command (the command
would end with the service that runs it):

```
powershell -ExecutionPolicy Bypass -File "C:\Program Files\MeshLess\uninstall.ps1"
```

`-ExecutionPolicy Bypass` for the same reason as above: under Windows' default policy `&
'...\uninstall.ps1'` stops with "running scripts is disabled on this system".

Either way, `uninstall.ps1` first removes the service, then tells the hub (`MeshLess-pipe
report-uninstall`, 5 s at most), so the site shows the PC as uninstalled, then deletes the program
and its data. In that order because the hub, once told, refuses the PC's key for good: when Windows
refuses to delete the service, nothing has changed, the PC stays reachable, and it can be run again.
When the hub cannot be reached it goes on, and the site shows the PC as not connected (or still
"removing") until it is deleted from the list. The Ctrl+Alt+Del policy gets back the value it had
before MeshLess, unless someone changed it since. It stays when the installer that set it was
v0.8.22 or older, which did not keep that value.
