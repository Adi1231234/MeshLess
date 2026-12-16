# pipe: the direct connection

`meshless-pipe` joins two machines with a direct WebRTC connection (pion/webrtc). The hub only
introduces them.

- On each managed PC it runs as a Windows service under SYSTEM (`serve`). A data channel
  labelled `ssh` reaches the SSH server inside it; one labelled `tcp:<port>` reaches that port on
  127.0.0.1, for the ports named in its config only (VNC on 5900).
- On the operator's side `forward` opens a local port that leads to one of those targets.

## Use

On a managed PC, with a config such as `C:\ProgramData\meshless\pipe.json`:

```json
{"hub": "https://hub.example.workers.dev", "id": "pc-1", "token": "<device token>",
 "admin_keys": ["ssh-ed25519 AAAA... operator"], "ports": ["5900"]}
```

```
meshless-pipe service install --config C:\ProgramData\meshless\pipe.json
meshless-pipe service start
```

The service starts with Windows, restarts on failure and logs to `pipe.log` beside the config.
Its SSH host key is made on first start, as `ssh_host_ed25519_key` beside the config (or at
`host_key_file`). Without `admin_keys` the SSH server is off.
`meshless-pipe serve --config ...` runs the same thing in the foreground.

On the operator's machine:

```
set MESHLESS_HUB=https://hub.example.workers.dev
set MESHLESS_TOKEN=<client token>
meshless-pipe forward --device pc-1 --target ssh --listen 127.0.0.1:0
```

It prints `ready <address>` once the direct connection is up; connect to that address, e.g.
`ssh -p <port> -i <key> admin@127.0.0.1 "dir C:\"` or `sftp -P <port> ...`. `--target tcp:5900`
leads to the PC's VNC server instead.

## Layout

- `internal/signal`: the WebSocket to the hub.
- `internal/peer`: one WebRTC connection, its network filters and candidate timing.
- `internal/bridge`: one data channel to one TCP connection, with backpressure.
- `internal/serve`: the device side. `internal/forward`: the operator side.
- `internal/sshd`: the SSH server: commands run through `cmd.exe /c` as Windows' own OpenSSH
  does, files over SFTP with Windows paths written `/C:/...`. Only the configured keys get in.
- `internal/svc`: the Windows service and its log.

## Findings that shaped it

- Windows keeps many temporary IPv6 addresses; gathering all of them made connecting take
  20 s or fail. Only the IPv6 address the OS itself would use is offered, and virtual adapters
  (WSL, Hyper-V, VPNs) are skipped. Connecting then takes under a second.
- Local candidates are held until the offer or answer is sent, so the other side never gets a
  candidate before the description it belongs to.
- The SSH server is the Go team's `x/crypto/ssh` used directly: `gliderlabs/ssh`, the usual
  wrapper, had no release since 2024. When a command ends, a program it left running may still
  hold its output open; `exec.Cmd.WaitDelay` (2 s) stops waiting for that program.
