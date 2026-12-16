# install: set up one Windows PC

Run once per PC, as administrator. Running it again updates the pipe and repairs the setup.

```
powershell -NoProfile -ExecutionPolicy Bypass -File install.ps1 `
  -Hub https://hub.example.workers.dev -DeviceId pc-1 -DeviceToken <token> `
  -AdminKey "ssh-ed25519 AAAA... operator" -VncPassword <8 characters>
```

Get the device token by enrolling the PC in the hub first (`POST /api/devices`, see
`worker/README.md`). `-PipeExe <path>` installs a local build instead of the latest release.

## What it does

- `vnc.ps1`: TightVNC Server as a SYSTEM service, so it can reach the sign-in and UAC screens
  (on the lock screen, send Ctrl+Alt+Del first; then typing works), from its
  own MSI with every setting given there: a password, connections from this PC only, no tray
  icon, no firewall opening, and no Java viewer page (which otherwise listens on 5800 on every
  address). The hub keeps the same password as `VNC_PASSWORD` for the web page.
- `pipe.ps1`: `meshless-pipe` as a SYSTEM service that starts with Windows, with its config
  and SSH host key in `%ProgramData%\meshless`, readable only by SYSTEM and administrators.
  `-AdminKey` goes into that config: the only key its SSH server accepts. Commands run as SYSTEM.

No account is created, and Windows' own OpenSSH Server is not used.
