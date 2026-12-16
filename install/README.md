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

- `account.ps1`: a local administrator account, `meshless`, with a random password kept nowhere
  and hidden from the sign-in screen. SSH sessions run as it.
- `ssh.ps1`: Windows' own OpenSSH Server (an optional feature, also on Windows Home; adding it
  took about 10 minutes on one PC). It listens on 127.0.0.1 only, accepts only `meshless`,
  and only with the operator's key (`administrators_authorized_keys`). Its firewall rule is
  turned off, since nothing outside the PC needs to reach it.
- `pipe.ps1`: `meshless-pipe` as a service that starts with Windows, with its config in
  `%ProgramData%\meshless`, readable only by SYSTEM and administrators.

Commands run over SSH as `meshless` have the full administrator token (High integrity), since
a key sign-in is not filtered by UAC.
