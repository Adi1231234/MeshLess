# pipe: the direct connection

`MeshLess-pipe` joins two machines with a direct WebRTC connection (pion/webrtc). The hub only
introduces them.

- On each managed PC it runs as a Windows service under SYSTEM (`serve`). A data channel
  labelled `ssh` reaches the SSH server inside it; one labelled `screen` reaches the screen
  helper (below). Nothing listens on the network.
- On the operator's side `forward` opens a local port that leads to one of those targets.

What passes between it, the hub and the other side: `docs/protocol.md`.

## Use

On a managed PC, with a config such as `C:\ProgramData\MeshLess\pipe.json`:

```json
{"hub": "https://hub.example.workers.dev", "id": "pc-1",
 "admin_keys": ["ssh-ed25519 AAAA... operator"]}
```

```
MeshLess-pipe service install --config C:\ProgramData\MeshLess\pipe.json
MeshLess-pipe service start
```

The service starts with Windows, restarts on failure and logs to `pipe.log` beside the config.
`service configure` gives the service already there this program's registration in place (an
update runs it, `install/swap.ps1`).
Only `hub` is needed. A PC with no `id` asks the hub to join, with its computer name, signed-in
user, Windows version and version, and waits for someone to approve it on the site; then it
keeps the `id` it was given in the config. Rejected, or not answered in time, it asks again only
when its service starts again. A device with an `id` signs in with its device key, by a fresh
challenge each time (`docs/protocol.md`); a `token` left in the config from before is ignored.
The device key is made on first need, as `device_ed25519_key` beside the config, and never logged.
Its SSH host key is made on first start, as `ssh_host_ed25519_key` beside the config. A line of
`admin_keys` that does not parse is skipped and logged by its index; without one valid key the
SSH server is off.
`MeshLess-pipe serve --config ...` runs the same thing in the foreground. `MeshLess-pipe version`
prints the release it was built as (`dev` for a local build); the device tells the hub that
version when it connects, and its SSH server names itself `SSH-2.0-MeshLess-pipe_<version>`.

On the operator's machine:

```
set MESHLESS_HUB=https://hub.example.workers.dev
set MESHLESS_TOKEN=<client token>
MeshLess-pipe forward --device pc-1 --target ssh --listen 127.0.0.1:0
```

It prints `ready <address>` once the direct connection is up; connect to that address, e.g.
`ssh -p <port> -i <key> admin@127.0.0.1 "dir C:\"` or `sftp -P <port> ...`. `--target screen`
leads to the PC's screen instead (an RFB server, which any VNC viewer opens), and `control`,
`files` or `shell` to the site's channels (`docs/protocol.md`), for trying them. TCP keeps no
message boundaries, so `shell` frames written back to back may arrive as one.

## Layout

- `internal/hub`: reaching the hub: the signaling WebSocket and its authenticated HTTP calls.
- `internal/netchange`: hears from Windows that this PC's network changed
  (`NotifyIpInterfaceChange` for the link, `NotifyUnicastIpAddressChange` for the addresses,
  which DHCP brings later; both from `x/sys/windows`).
- `internal/peer`: one WebRTC connection, its network filters, candidate timing and candidate counts.
- `internal/bridge`: one data channel to one stream (a TCP connection or the screen helper),
  with backpressure. While a screen is watched, files and commands keep the upload line's queue
  short, LEDBAT style (RFC 6817), so the screen does not wait behind them (`delay.go`).
- `internal/serve`: the device side. It answers a malformed signaling message with an error,
  and reconnects by the hub's reason (`retry.go`): at once after a drop, an hour later once the
  hub no longer admits the device, and ever later while another PC with its id replaces it.
  While the hub is out of reach, or drops the socket again within 2 minutes, the waits grow to a
  minute; a change of this PC's network ends such a wait and starts them over (`reconnect.go`).
  `internal/forward`: the operator side.
- `internal/sshd`: the SSH server: commands run through `cmd.exe /c` as Windows' own OpenSSH
  does (as SYSTEM, or as the person signed in at the screen when the session sets
  `MESHLESS_AS=user`); files over SFTP with Windows paths written `/C:/...`. Only the
  configured keys get in. `MESHLESS_SHOW=1` also shows the command on that person's screen:
  `internal/show` runs it through `MeshLess-pipe show-command` (hidden, as the user), which
  starts `show-here` in a console window on `winsta0\default` (Go's exec cannot name the
  desktop) that runs the command and copies its output to that window and back to SSH. The
  window is titled with `MESHLESS_TITLE` (the command the MCP was asked for, not its
  PowerShell wrapper), else the command line.
  A channel closed before its command ends ends the command (`cut.go`). With
  `MESHLESS_DETACH=1` the command goes on without its session (`detach.go`).
- `internal/job`: runs a command in a Windows job, to end it with everything it started, or to
  let go of them once it ended. Also the pair of jobs that keeps what breaks away, and the I/O
  completion port that tells of every program that starts or ends in them.
- `internal/runs`: follows a command with a run id until the last program it started has ended,
  across a restart of the pipe, by one record in a file for each run (`docs/protocol.md`,
  "Runs").
- `internal/event`: the events the pipe reports to the hub's log (`docs/protocol.md`, "The event
  log"). `internal/serve/report.go` queues and sends them, so no session waits for the hub.
  `internal/files/transfers` finds the files an SFTP session moved in its packets, as pkg/sftp
  has no hook for it.
- `internal/files`, `internal/shell`, `internal/control`: the site's `files` (pkg/sftp),
  `shell` (PowerShell in a ConPTY, `charmbracelet/x/conpty`, ttyd's framing) and `control`
  (JSON-RPC 2.0 by `sourcegraph/jsonrpc2`: PC details from `shirou/gopsutil`, a message box
  by `WTSSendMessage`, restart, shutdown and sleep after a confirm, and the runs) channels
  (`docs/protocol.md`).
- `internal/session`: starts the screen helper in the console session, presses Ctrl+Alt+Del
  for it (only a service may), runs a command as the person signed in there, names that person
  and shows them a message box.
- `internal/screen`: the screen helper, `MeshLess-pipe screen-helper`: an RFB server on its
  stdin and stdout that captures the screen; `internal/screen/input` types and clicks for it
  with `SendInput`. It asks noVNC for the QEMU Extended Key Event (`qemukeys.go`), so each key
  comes with its physical scan code and is typed by it: the PC's own layout makes the character
  and every shortcut is the PC's (Ctrl+=, Win+.). A key without one (a phone's keyboard) is
  typed by its keysym. Key events go at least 8 ms apart, as a USB keyboard's do
  (`input/pace.go`): injected all at once, Windows 11's Notepad typed two of six keys and held
  the rest until more input came. For a character in noVNC's keysym table (Cyrillic, Greek,
  Arabic, Hebrew...) noVNC sends the old X11 keysym, not the Unicode one; `input/keysyms.txt`
  maps each back to its character. It is made by `go generate` (`input/gen_keysyms.go`) from
  noVNC's own `core/input/keysymdef.js` at the version the site's import map pins
  (`site/index.html`); CI checks it is current. When the viewer leaves,
  every key and button it left down is let go. Windows ignores Ctrl+Alt+Del and Win+L from
  `SendInput`, so the helper carries those out itself (`input/shortcuts.go`): the service sends
  the first, `LockWorkStation` does the second. `internal/screen/clipboard` shares the
  clipboard's text with the viewer (RFB's Extended Clipboard, UTF-8; `docs/protocol.md`): a
  message-only window on the person's desktop is told of each change by
  `AddClipboardFormatListener` and owns what it sets as `CF_UNICODETEXT`. A clipboard another
  program holds open is tried again for 0.2 s (Windows tells no one when it lets go). The
  viewer's keys and clicks that follow its announced paste wait for the text (`paste_gate.go`).
- `internal/svc`: the Windows service and its log.
- `internal/leave`: MeshLess leaving a PC. `MeshLess-pipe report-uninstall --config FILE` tells
  the hub (signed in as the device, by its key, 5 s at most); `install/uninstall.ps1` runs it first. When the
  hub sends `uninstall` (`"from": "hub"` only), the service starts the `uninstall.ps1` kept beside
  it in a process of its own, which outlives the service it stops.

## Findings that shaped it

- The screen follows MeshCentral's agent: a service in session 0 sees no desktop, so for each
  viewer it starts a copy of itself in the user's session with its own token (the session id
  changed), and that copy follows whichever desktop has the input (the normal one, or the sign-in
  and UAC one). Input and Ctrl+Alt+Del are Windows calls through `x/sys/windows`. No separate
  VNC server is installed.
- The screen is sent as it changes, not on a timer (`sender.go`, `source_windows.go`). Capture
  is Windows' Desktop Duplication (`internal/screen/dup`, on the COM bindings of
  `kirides/go-d3d`, MIT, pure Go): it waits for a change instead of looking every 100 ms. Where
  it is not available (no graphics driver, a monitor on a second graphics adapter, the secure
  desktop for a helper that is not SYSTEM) that monitor falls back to `kbinani/screenshot` (GDI)
  every 100 ms, and tries again when the desktop or the monitors change. Each monitor's capture
  logs the way it captures (with why Desktop Duplication was not used) as it starts and when
  that way changes, not on each new duplication. go-d3d's own
  `OutputDuplicator` is not used: it hides the move rectangles, prints to stderr (the helper's
  channel to the service) and busy-loops when the desktop image is in system memory.
- Each monitor has its own capture on its own thread (`watch_windows.go`), and `compose.go` puts
  their pictures on one canvas the size of the view the viewer picked (`internal/screen/layout`;
  one monitor or all, `docs/protocol.md`). A monitor out of the view is not asked for a picture.
  The pace below counts the whole process, so all monitors share half a core. A turned monitor
  (portrait) is turned back in `dup/rotate.go` and sends no moves; this, and more than one
  monitor, are tested only with fake monitors, since every PC at hand has one landscape monitor.
  When the monitors change the captures are started again on new threads. Windows does not
  close a desktop a thread is on, so each old thread's desktop handle is closed once that
  thread has ended (`desk_windows.go`); `watch_windows_test.go` counts the helper's desktop
  handles across monitor changes.
- noVNC turns on RFB's continuous updates once the server answers its pseudo-encoding with
  EndOfContinuousUpdates; from then on each change is pushed without waiting for a request.
  Classic request and answer still work for viewers that do not ask. The helper asks for the
  next look at the screen only after its last update was written, and the bridge reads the
  screen's output only while what waits in the data channel stays under a limit sized from the
  line's delay, at most about 25 ms of queue (`bridge.Live`; files and commands keep a megabyte,
  less while a screen is watched, and one message while a screen has more to send), so a slow
  link gets the newest screen and never a queue of old ones. On a fast link the CPU is the limit instead, so the next
  look also waits until the helper's own CPU time (`GetProcessTimes`) is back within half a
  core, and comes at most 30 times a second (`pace.go`). A still moment saves up a little CPU
  time, so the first change after it goes out at once.
- Changed 64-pixel tiles become JPEG rectangles of up to 4 rows of tiles, encoded in parallel.
  While a large part of the screen keeps changing the quality drops to 40, and 300 ms after it
  stops those tiles are sent again at 80 (as KasmVNC does). Regions Windows reports as moved go
  as CopyRect.
- The captured picture has no mouse pointer, so the helper sends the pointer's shape (RFB's
  VMware cursor, which has an alpha channel and which noVNC asks for first) and noVNC draws it
  as the browser's own pointer, at the PC's size whatever the picture's scale. The shape is read
  from the cursor's bitmaps (`GetIconInfo`, through `lxn/win`, which `kbinani/screenshot`
  already brings) and sent again only when the cursor's handle changes, checked with each frame.
  Pixels that invert the screen (the text I-beam) become black edged in white.
- The pointer's place goes only to a viewer that lists RFB's PointerPos (-232), and only when it
  is not where that viewer put it (`screen/pointer_place.go`). Each injected move is read back at
  once, as Windows may have put the pointer elsewhere (the edge of a monitor). No loop looks for
  moves: Desktop Duplication wakes the capture on them, and the GDI fallback looks with each
  frame.
- Only the IPv6 address the OS itself would use is offered, and virtual adapters are skipped
  (`docs/findings.md`, the direct path). Local candidates are held until the offer or answer is
  sent, so the other side never gets a candidate before the description it belongs to.
- The SSH server is the Go team's `x/crypto/ssh` used directly: `gliderlabs/ssh`, the usual
  wrapper, had no release since 2024. When a command ends, a program it left running may still
  hold its output open: once the command has ended, the output may keep the server waiting 2 s in
  all before it is cut (`sshd/output.go`). Time the client takes to read does not count, so a
  slow link gets the last output too; `exec.Cmd.WaitDelay` counted it and lost that output.
