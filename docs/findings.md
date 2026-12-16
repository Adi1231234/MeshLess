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

## The command channel: an SSH server inside the pipe

- The first version used Windows' own OpenSSH Server with a hidden local administrator account
  for the operator's key. It worked, but meant three programs to install and an extra account.
  Now one program does it: the SSH server inside meshless-pipe, running as SYSTEM, which
  accepts only the keys in its config. Nothing listens on the network.
- What Windows' sshd taught (kept because the MCP's runner still follows it):
  - It put each command in a job (flags 0x2800) that ended everything the command left
    running, so a launcher had to start the runner outside that job. Our server has no such
    job, and that launcher (`boot.ps1`) is gone: it cost 1.5-3 s per command once the server
    ran as SYSTEM. A warm command now takes 0.25 s.
  - `[Console]::In` under it never returned from a read that started before data arrived.
    Under our server it does, but the runner keeps reading through a `FileStream`.
  - `[Environment]::Exit` took 2.2 s to end PowerShell, so the runner ends itself directly.
- Uploading 8 MB to a store PC takes about 1 s over SFTP.
- After a service stops, Windows reports it stopped a moment before its process ends and lets
  go of the exe; replacing the exe at once failed. The installer now waits for the process.

## The screen

- noVNC 1.7 takes an `RTCDataChannel` in place of a WebSocket. The VNC server speaks first, so
  the channel must be handed to noVNC in the task it opens in, or the screen stays blank.
- TightVNC's MSI takes every setting on its command line; without `ACCEPTHTTPCONNECTIONS=0`
  it also serves a Java viewer page on port 5800 on every address.

- The UAC prompt and the lock screen, tested through the site (TightVNC as SYSTEM, Windows 11
  23H2): the UAC prompt showed and took keys and clicks. On the lock screen, the first picture
  ignored keys and clicks, but Ctrl+Alt+Del opened the PIN box and typing there worked.
