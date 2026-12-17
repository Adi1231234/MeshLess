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
3. The two pipes open a direct WebRTC connection: over IPv6 when both sides have it, and over
   IPv4 hole punching otherwise. Cloudflare TURN is the fallback only when no direct path exists.
4. Through that connection: an SSH server inside the pipe itself for commands and files (run as
   SYSTEM, for the operator's key only), and the screen, mouse and keyboard, also from inside the pipe.

## Parts
- `pipe/` - the per-PC service and the client side, in Go on
  [pion/webrtc](https://github.com/pion/webrtc), with an SSH and SFTP server inside
  ([x/crypto/ssh](https://pkg.go.dev/golang.org/x/crypto/ssh), [pkg/sftp](https://github.com/pkg/sftp)).
- `worker/` - Cloudflare Worker + Durable Object: signaling, the device registry, sign-in,
  adding and removing PCs, TURN credentials, and serving the site.
- `site/` - the web page: the PC list, adding and removing PCs, and the desktop of any PC in the
  browser with [noVNC](https://github.com/novnc/noVNC) over a WebRTC data channel.
- `mcp/` - an MCP server, so an AI assistant can list devices, run commands, transfer files
  and reboot PCs, over SSH with
  [asyncssh](https://github.com/ronf/asyncssh).
- `install/` - one script that sets up a PC: the pipe as one SYSTEM service, and nothing else.
- `tools/rollout/` - updates PCs that already run MeshLess, through MeshLess itself.
- `docs/` - what was measured and why the design is what it is.

## Principles
As little code of our own as possible: large, maintained libraries do the work, and our code
only connects them. Every source file stays under 150 lines. See [CLAUDE.md](CLAUDE.md).

## License
[MIT](LICENSE)
