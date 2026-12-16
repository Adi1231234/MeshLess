# pipe: the direct connection

`meshless-pipe` carries TCP ports between two machines over a direct WebRTC connection
(pion/webrtc). The hub only introduces them.

- On each managed PC it runs as a Windows service (`serve`) and lets clients reach the ports
  named in its config, on 127.0.0.1 only (OpenSSH Server on 22, VNC on 5900).
- On the operator's side `forward` opens a local port that leads to one of those ports.

## Use

On a managed PC, with a config such as `C:\ProgramData\meshless\pipe.json`:

```json
{"hub": "https://hub.example.workers.dev", "id": "pc-1", "token": "<device token>", "ports": ["22", "5900"]}
```

```
meshless-pipe service install --config C:\ProgramData\meshless\pipe.json
meshless-pipe service start
```

The service starts with Windows, restarts on failure and logs to `pipe.log` beside the config.
`meshless-pipe serve --config ...` runs the same thing in the foreground.

On the operator's machine:

```
set MESHLESS_HUB=https://hub.example.workers.dev
set MESHLESS_TOKEN=<client token>
meshless-pipe forward --device pc-1 --port 22 --listen 127.0.0.1:0
```

It prints `ready <address>` once the direct connection is up; connect to that address.

## Layout

- `internal/signal`: the WebSocket to the hub.
- `internal/peer`: one WebRTC connection, its network filters and candidate timing.
- `internal/bridge`: one data channel to one TCP connection, with backpressure.
- `internal/serve`: the device side. `internal/forward`: the operator side.
- `internal/svc`: the Windows service and its log.

## Findings that shaped it

- Windows keeps many temporary IPv6 addresses; gathering all of them made connecting take
  20 s or fail. Only the IPv6 address the OS itself would use is offered, and virtual adapters
  (WSL, Hyper-V, VPNs) are skipped. Connecting then takes under a second.
- Local candidates are held until the offer or answer is sent, so the other side never gets a
  candidate before the description it belongs to.
