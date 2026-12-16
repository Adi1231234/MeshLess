# install: set up one Windows PC

Run once per PC, as administrator. Running it again updates the pipe and repairs the setup.

```
powershell -NoProfile -ExecutionPolicy Bypass -File install.ps1 `
  -Hub https://hub.example.workers.dev -DeviceId pc-1 -DeviceToken <token> `
  -AdminKey "ssh-ed25519 AAAA... operator"
```

Get the device token by enrolling the PC in the hub first (`POST /api/devices`, see
`worker/README.md`). `-PipeExe <path>` installs a local build instead of the latest release.

## What it does

- `sas.ps1`: lets services press Ctrl+Alt+Del (the `SoftwareSASGeneration` policy), so the
  screen can open the sign-in box on the lock screen.
- `pipe.ps1`: `meshless-pipe` as a SYSTEM service that starts with Windows, with its config
  and SSH host key in `%ProgramData%\meshless`, readable only by SYSTEM and administrators.
  `-AdminKey` goes into that config: the only key its SSH server accepts. Commands run as SYSTEM.

No account is created, and nothing else is installed: no VNC server, and not Windows' own
OpenSSH Server. The screen is inside `meshless-pipe` too.

## Remove

`uninstall.ps1` removes the service, its program and its data. Run it as administrator, not
through MeshLess (the command would end with the service that runs it). Then remove the PC
from the hub with `DELETE /api/devices?id=<id>`.
