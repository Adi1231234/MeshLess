# meshless

Remote management for a small fleet of Windows PCs with **no central server**.
Every PC connects **directly** to the others, peer to peer. A small on-demand service on
your own Cloudflare account only introduces the peers; it never carries their data.

**Status:** design stage. No code yet.

## Why
Self-hosted remote management (MeshCentral and similar) routes everything through one
always-on server. When that machine goes down, every PC becomes unreachable. meshless has
no such machine.

## How it works
1. Each PC runs a small service, the **pipe**, from boot. It keeps one idle WebSocket open to
   a Cloudflare Durable Object, which sleeps (hibernates) and costs nothing while idle.
2. To reach a PC, a client asks the Worker. The Worker passes connection details between the
   two sides (WebRTC signaling) and steps out.
3. The two pipes open a direct WebRTC connection: over IPv6 when both sides have it, and over
   IPv4 hole punching otherwise. Cloudflare TURN is the fallback only when no direct path exists.
4. Through that connection run ready-made tools: Windows' built-in OpenSSH Server for commands
   and files, and a VNC server for the screen, mouse and keyboard.

## Parts
- `pipe/` - the per-PC service and the client side, in Go on
  [pion/webrtc](https://github.com/pion/webrtc). Forwards local TCP ports over the direct connection.
- `worker/` - Cloudflare Worker + Durable Object: signaling, device registry, permissions,
  TURN credentials, and serving the site. Sign-in with Cloudflare Access.
- `site/` - the web page: device list, and the desktop of any PC in the browser with
  [noVNC](https://github.com/novnc/noVNC) over a WebRTC data channel.
- `mcp/` - an MCP server, so an AI assistant can list devices, run commands (also as the
  logged-in user), transfer files and send power actions, over SSH with
  [asyncssh](https://github.com/ronf/asyncssh).
- `install/` - one script that sets up a PC: the pipe service, OpenSSH Server, and
  [UltraVNC](https://github.com/ultravnc/UltraVNC) as a service, all reachable only through the pipe.
- `docs/` - design decisions and measurements.

## Principles
As little code of our own as possible: large, maintained libraries do the work, and our code
only connects them. Every source file stays under 150 lines. See [CLAUDE.md](CLAUDE.md).

## License
[MIT](LICENSE)
