# MeshLess

Remote management for a small fleet of Windows PCs with **no central server**.
Every PC connects **directly** to the others, peer to peer. A small on-demand service on
your own Cloudflare account only introduces the peers; it never carries their data.

**Status:** working on several PCs: commands, files and the screen, all over a direct connection.
The screen works on the lock screen too (Ctrl+Alt+Del, then the PIN). Commands run as SYSTEM or
as the person at the screen. The site signs people in with Google through Cloudflare Access, and
adds a PC with a one-file installer or removes MeshLess from one.

## Why
Self-hosted remote management (MeshCentral and similar) routes everything through one
always-on server. When that machine goes down, every PC becomes unreachable. MeshLess has
no such machine.

## How it works
1. Each PC runs a small service, the **pipe**, from boot. It keeps one idle WebSocket open to
   a Cloudflare Durable Object, which sleeps (hibernates) and costs nothing while idle.
2. To reach a PC, a client asks the Worker. The Worker passes connection details between the
   two sides (WebRTC signaling) and steps out.
3. The two sides open a direct WebRTC connection: over IPv6 when both have it, and over IPv4
   hole punching otherwise. A relay (Cloudflare TURN) is the fallback when neither works, within a
   free monthly budget the hub enforces.
4. Through that connection: an SSH server inside the pipe itself for commands and files (run as
   SYSTEM, for the operator's key only), and the screen, mouse and keyboard, also from inside the pipe.

## Parts
- `pipe/` - the per-PC service and the client side, in Go on
  [pion/webrtc](https://github.com/pion/webrtc), with an SSH and SFTP server inside
  ([x/crypto/ssh](https://pkg.go.dev/golang.org/x/crypto/ssh), [pkg/sftp](https://github.com/pkg/sftp)).
- `worker/` - the hub: a Cloudflare Worker + Durable Object for signaling, the device registry,
  sign-in, adding and removing PCs, TURN credentials when configured, and serving the site.
- `site/` - the web page: the PC list, adding and removing PCs, and the desktop of any PC in the
  browser with [noVNC](https://github.com/novnc/noVNC) over a WebRTC data channel.
- `mcp/` - an MCP server, so an AI assistant can list devices, run commands, transfer files
  and reboot PCs, over SSH with
  [asyncssh](https://github.com/ronf/asyncssh).
- `pclock/` - whose turn it is on each PC, when many AI agents use the same ones: a Python package
  for the MCP servers.
- `install/` - the script that sets up or updates a PC: the pipe as one SYSTEM service, and the
  policy that lets it press Ctrl+Alt+Del.
- `tools/rollout/` - updates PCs that already run MeshLess, through MeshLess itself.
- `tools/keys/` - puts your computer's SSH key in place of a lost one on the PCs.
- `tools/backup/` - keeps a copy of the hub's device list on your own computer.
- `docs/` - how the parts talk (`protocol.md`), what was measured and why the design is what
  it is (`findings.md`), and what to do when a laptop, the hub or a PC is lost (`recovery.md`).

## Run it
1. Deploy the hub to your Cloudflare account, with the site behind Google sign-in:
   `worker/README.md`.
2. Add PCs: "add a PC" on the site, or `install/install.ps1` on each one (`install/README.md`).
3. Reach them: the site for the screen; the MCP for an AI assistant (`mcp/README.md`); or
   `MeshLess-pipe forward` with any SSH or VNC client (`pipe/README.md`).
4. Release: a tag `v*` builds the pipe (`.github/workflows/release.yml`); `tools/rollout/`
   updates the PCs to it.

## Principles
As little code of our own as possible: large, maintained libraries do the work, and our code
only connects them. Every source file stays under 150 lines. See [CLAUDE.md](CLAUDE.md).

## License
[MIT](LICENSE)
