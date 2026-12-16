# Findings

What was measured while building meshless, and what each finding changed. Addresses and names
here are placeholders.

## The direct path (2026-12)

- **IPv6** connects directly between two home or office networks behind carrier NAT, once both
  sides send first. Measured between two ISPs: connected in 0.6 s, 15 ms round trip.
- **IPv4 hole punching** works too, but one home ISP sends a single socket out through two
  public addresses, depending on the destination: STUN servers in some networks saw
  198.51.100.54, others 203.0.113.188. Punching worked only once both were offered. So the hub
  hands out STUN servers in several networks (`worker/src/ice.ts`), and every address found
  is offered. Tested from a home network and from a phone hotspot, both ways.
- **Windows keeps many temporary IPv6 addresses.** Offering all of them made pion try hundreds
  of pairs: connecting took 18 s or failed. Offering only the address the OS itself would use,
  and skipping virtual adapters (WSL, Hyper-V, VPNs), brought it to under a second
  (`pipe/internal/peer`).
- Throughput is the lines' own: 70 MB/s on one machine, and between two ISPs the slower
  side's upload (about 1 MB/s out of the store, 6 MB/s into it).

## Windows' OpenSSH Server as the command channel

- It installs as an optional feature on Windows Home too (about 10 minutes, no restart).
- A key sign-in by an administrator gets the full token (High integrity), no UAC filtering.
- `administrators_authorized_keys` must be readable by SYSTEM and administrators only;
  `icacls` inheritance flags on a file leave it with no permissions at all.
- Four behaviours shaped how the MCP runs a command; see `mcp/README.md`: the 8191-character
  `cmd.exe` line, the job that ends what a command leaves running, a closed channel that does
  not stop its command, and `[Console]::In` reads that never return.
- `[Environment]::Exit` took 2.2 s to end PowerShell; a whole command takes 0.3-0.6 s.

## The screen

- noVNC 1.7 takes an `RTCDataChannel` in place of a WebSocket. The VNC server speaks first, so
  the channel must be handed to noVNC in the task it opens in, or the screen stays blank.
- TightVNC's MSI takes every setting on its command line; without `ACCEPTHTTPCONNECTIONS=0`
  it also serves a Java viewer page on port 5800 on every address.

## Still open

- Typing on the sign-in and UAC screens: Windows update KB5080542 (January 2026) ignores
  injected input there except from UIAccess or elevated programs. TightVNC runs as SYSTEM; this
  has not been tried yet.
