# Findings

What was measured while building MeshLess, and what each finding changed. Addresses and names
here are placeholders.

## The direct path (2026-12)

- **IPv6** connects directly between two home or office networks behind carrier NAT, once both
  sides send first. Measured between two ISPs: connected in 0.6 s, 15 ms round trip.
- **IPv4 hole punching** works too, but one home ISP sends a single socket out through two
  public addresses, depending on the destination: STUN servers in some networks saw
  198.51.100.54, others 203.0.113.188. Punching worked only once both were offered. So the hub
  hands out STUN servers in several networks (`worker/src/ice/servers.ts`), and every address found
  is offered. Tested from a home network and from a phone hotspot, both ways.
  Confirmed with the real pipe (2026-12-17): with IPv6 blocked for MeshLess-pipe on a store
  PC, a laptop on a phone hotspot reached it over IPv4 directly (server reflexive, no relay) in
  1 s; a command, an 8 MB upload and the screen all worked.
- **The relay** (Cloudflare TURN, on since 2026-12-18): a connection to a store PC forced to use
  only relay candidates connected in about 1.0 s with an 18 ms round trip (relay/udp on this side,
  server reflexive/udp on the PC's), while normal connections with TURN offered stayed direct
  (host/udp on both sides).
- **Windows keeps many temporary IPv6 addresses.** Offering all of them made pion try hundreds
  of pairs: connecting took 18 s or failed. Offering only the address the OS itself would use,
  and skipping virtual adapters (WSL, Hyper-V, VPNs), brought it to under a second
  (`pipe/internal/peer`).
- Throughput is the lines' own: 70 MB/s on one machine, and between two ISPs about 95% of the
  slower side (see "Moving files" below).

### Fewer relay addresses (2026-12-28)

pion/ice (v4) sends all its connectivity checks from one loop, and the first check from a relay
address to a new peer address waits a full round trip for a TURN permission (pion/turn issue 615;
v5.1.4 `internal/client/udp_conn.go`, `WriteTo` -> `createPermission`). Cloudflare names 6 TURN URLs,
each reached over IPv4 and IPv6, so each side had about 12 relay addresses. The loop then stood still
for seconds, and answers on good direct paths came too late and were dropped.

Measured with pipe v0.8.22, fresh connections:

- The client's own PC as the device: with all 6 URLs 5 of 8 connected, in 18 to 20.5 s; with
  one UDP and one TLS 443 URL 4 of 4, in 5.6 to 6.9 s; with no relay 4 of 4, in 1.5 to 1.7 s.
- Another PC: 2.4 to 3.6 s with all 6, 1.6 to 2.0 s with the two.

So the hub hands out only the relay over UDP 3478 and the one over TLS 443 (`worker/src/ice/turn.ts`).
The second is the only way in for a network that blocks UDP. Alone, with both sides on relay addresses
only, it connected in 3.2 to 3.5 s, on one machine and to another PC.

This only makes the problem smaller: every relay address still blocks the loop. The real fix is a pion
that asks for the permissions in the background (`AsyncCreatePermission`), in both the client and the
service, once a pion/ice release turns it on. After that the list can be widened again.

### One session found no path (2026-12-24, cause not proven)

One session to a healthy PC ended with `no direct path to the device was found in time`; the next
try worked. Either the PC's answer and candidates came after the 20 s or never, or they came and no
path worked. Reproduced locally, both gave that same text, and no log told them apart.

Ruled out, since each ends with another text: a PC not at the hub, a hub that refuses or closes the
connection, and candidates that arrive without the answer. Slow calls to the hub before the offer
do not use up the 20 s, unless they take over 20 s themselves: the whole attempt ends at 40 s.

So the error now carries the facts, and the PC's `pipe.log` its side (`<session>: answer sent ...`,
and `<session>: failed, candidates sent ...` about 30 s after the offer). How to read them:

- `answer never`: the PC's log has `answer sent` at that time: the answer was lost or late on its
  way. It has not: the offer did not reach the PC, or its log says why it sent none.
- `answer after N s` and `received 0`: the PC's candidates were lost, or it sent none (its log says).
- `answer after N s`, candidates received, `ICE checking`: no path between those candidates worked.
- `failed to send`: this side's connection to the hub broke. `hub N s` large: the hub was slow.
- `no ICE servers from the hub after N s` or `no socket to the hub after N s`: it never got as far as
  the offer; the end of the line says why.

## Why devices lose the hub (2026-12)

Both store PCs' pipe logs from 2026-12-17 18:43 to 12-24 01:50 UTC hold 186 drops. How the line in
the log ends tells who closed the socket:

- **113 `close 1006 ... unexpected EOF`:** the other end finished the stream without a Close frame.
  - 80 are both PCs at once, at the 40 restarts below. 6 more are both at once (three times), not at
    a deploy, before the hub recorded its starts: probably the same, not shown.
  - 27 are one PC alone. They fall evenly over the 25 s ping cycle and none is a timeout. 13 came in
    the 10 minutes before a restart (4.6% of the time), and 10 within 20 s of a cut of the other
    Worker below (1.9 expected), 4 of them not before a restart. So part of them is Cloudflare's too,
    but no single one can be assigned. 10 match nothing.
- **56 `use of closed network connection`:** our own side, each time because the service was stopped:
  54 by an install, an update or a service restart, 2 by a restart of Windows. `Stop` cancels the
  context and `listen` closes the socket (`pipe/internal/svc/svc.go`, `pipe/internal/serve/serve.go`).
  A failed ping write ends in the same line, but a multiple of 25 s after connecting and with the
  sessions left open; none of the 56 was like that.
- **14 `forcibly closed by the remote host`:** the PC's packets reached a server that did not know the
  connection. The hub did not notice (the next `connected` has `replaced`), and in 13 of 14
  Cloudflare's half stayed open about 1,000 s longer, as after a line that goes silent. On two
  evenings (9 of them) the traffic moved from Frankfurt to Rio de Janeiro and back in those minutes.
  For 4 a route change is likely, not shown, and 1 is unexplained. Not a deploy or a restart of the
  hub. A server that silently forgets the connection gives the same reset at the next ping or TCP
  keep-alive (0 or 15 s into the cycle). Who changed the route is not known; the hop limit of the
  reset in a packet capture on the PC would tell.
- **2 other network errors** (timed out, `aborted by the software in your host machine`): the store's
  local network was down, with DNS, route and DHCP errors in Windows' log in the same minutes.
- **1 `close 1001`:** "CloudFlare WebSocket proxy restarting".

What a drop costs: after the 113 of code 1006 a device was back in 3 s (median), 12 s at most, nearly
always on its first try. Of the other 73, five took longer than 15 s: a service reinstall (19 s), two
restarts of Windows (51 and 70 s) and the local network (107 and 32 s). Open sessions are direct and
went on through six restarts of the hub. A call that started in the gap failed: the hub answered
`unreachable` at once. It now holds the message until the device is back (`docs/protocol.md`,
"Signaling").

**The restarts are Cloudflare's.** Every 3 to 4 hours (40 times in 6 days, median 3.55 h) the hub's
object started again under the same version (`hub.started`), so not a deploy. The hub's analytics had
no exception, CPU or memory error (2.7 MB of 128 at most), and nothing in the code can reset the
object. "Durable Objects will occasionally shut down and objects are restarted", among others for
"Cloudflare updates to the Workers runtime system" and "decisions on where to host objects"
([lifecycle](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/)).
Which of the two each one was cannot be read anywhere. Hibernation, which the hub uses, does not
prevent it: it keeps the sockets while the object sleeps and through a deploy, but "when a Durable
Object shuts down, WebSocket connections are terminated automatically" (same page).

An unrelated Worker in the same account was cut at the same moments. Its 1,269 requests to objects
from 12-18 00:00 to 12-24 01:57 UTC that did not end in `success` (`durableObjectsInvocationsAdaptiveGroups`,
end = `datetime` + `wallTime`; `datetime` is the start) against the 40 restarts:

- within 5 s: 10 of 40. Those windows cover 2.31% of the time, so 0.9 expected by chance.
- within 20 s: 20 of 40 (7.12%, 2.8 expected).
- within 60 s: 30 of 40 (15.34%, 6.1 expected).

Moving all 40 times together by any other amount of more than 10 minutes never gave 20 or 30, and 10
in only 4 of 525,401 one-second steps. The restarts (day and time in UTC), each with the seconds to
the nearest such end:

```
12-18  00:54:50 +387, 04:15:54 +123, 09:04:52 -2, 12:38:23 +7, 16:11:38 -21
       19:44:37 -58, 23:11:04 +4
12-19  02:38:05 -12, 07:56:41 -121, 11:28:53 -11, 14:52:50 +4, 18:23:53 +57
12-20  01:25:15 +36, 05:06:59 -37, 08:33:06 +23, 12:08:42 +5, 15:26:32 +271
       19:05:24 -125, 22:45:01 +6
12-21  02:18:04 +71, 05:43:01 -45, 09:02:59 +3, 12:36:58 -5, 16:13:59 -11
       20:05:02 +84, 23:51:45 +3
12-22  02:14:21 +28, 05:05:02 -60, 05:36:51 -342, 10:25:01 +5, 14:24:13 -18
       18:12:18 -6, 22:19:06 -2
12-23  01:21:40 +39, 04:46:10 +20, 08:26:37 -70, 12:22:49 +0, 16:26:33 +91
       19:28:49 -13, 22:47:25 -6
```

## The pipe's handles (2026-12-24)

- **A handle count that rises and stays is not a leak here.** On both store PCs it rose by about
  100 to 150 during a test and stayed at about 670. 840 sessions of every kind against one
  device (local hub, 4 at a time, every fourth client ended abruptly): 199 handles at the start,
  546 after 56 sessions, 570 after 196, 573 after 840. After a minute's rest: 535 handles, the
  same 9 goroutines and 15 files and sockets as at the start, and 2 MB of heap.
- What stays belongs to Go's threads: 7 at the start, 39 after, about 12 handles each. Go keeps
  each thread it once needed for as long as the process lives, so the count follows the most
  that ever ran at once, not the number of sessions.
- A session whose client vanished keeps its sockets for about 25 s more, until ICE gives up. A
  live one keeps about 28 open for as long as it lasts, though it uses one pair of addresses.
- To tell a leak from this, compare by handle type, after a rest, two counts that both come
  after the first 200 sessions. `MESHLESS_SOAK=1` runs such a test (`pipe/internal/forward/soak_test.go`).

## The command channel: an SSH server inside the pipe

- The first version used Windows' own OpenSSH Server with a hidden local administrator account
  for the operator's key: three programs to install and an extra account. Now the SSH server
  inside MeshLess-pipe does it, as SYSTEM, for the keys in its config only. Nothing listens on
  the network.
- Windows' sshd put each command in a job (flags 0x2800) that ended everything it left running,
  and starting the runner outside that job cost 1.5-3 s per command. Our server puts each command
  in a job of its own instead, created suspended, put in the job, then resumed, also as the person
  at the screen (a job of the service, in session 0, takes a process of the user's session). The
  job ends everything when the channel closes before the command ends, and lets go when it ends.
  Two more of sshd's lessons stay in the MCP's runner: a
  `[Console]::In` read started before data arrived never returned (it reads a `FileStream`), and
  `[Environment]::Exit` took 2.2 s (it ends its own process).
- A command used to cost about 3 round trips plus about 0.2 s on the PC (PowerShell starts in
  ~87 ms, the runner took ~100-150 ms): on a store PC, 20 warm calls of `1`, median 331 ms and
  p90 365 ms as SYSTEM, 328 and 355 ms as the user (round trip ~25-30 ms). Now the MCP starts each
  PC's next PowerShell and runner ahead (`mcp/src/meshless_mcp/spare.py`), so a call costs one
  round trip plus the command: median 53 ms and p90 62 ms as SYSTEM, 63 and 79 ms as the user.
  A call that comes before the one started ahead is ready waits for the rest of its start (about
  0.2 s); five at once took 53 ms for one and about 310 ms for the others, as before.
  Taking turns (`pclock/`) and asking what the command left added about 200 ms to that on a busy
  laptop: the question median 81 ms, reading the lock file again after joining 17 ms (at times
  0.4 to 2 s), its two writes 19 ms. The question is now open while the command runs
  (`mcp/src/meshless_mcp/left.py`) and a turn given on joining is not read again: 50 calls each,
  alternating, median 418 ms before and 312 ms after, at the least 161 and 118 ms. A first call
  still waits for two connections one after the other, about 6.5 s each.
  Until the MCP said so (`MESHLESS_AHEAD`), the PC timed such a PowerShell from its start: a
  2.1 s command sent 20 s after the one before was logged as 22.4 s, and one never used as a
  command with exit code 1 (what `TerminateJobObject` gives a stopped program).
- A PowerShell that ends with `exit` was gone ~75 ms after the command was written to it locally;
  ending it with `TerminateProcess` instead took longer (~145 ms), so the runner uses `exit`.
- Uploading 8 MB to a store PC takes about 1 s over SFTP.
- A stopping service used to drop its direct connections without a word, so a client noticed
  only after 25 s of silence and the first call in that time failed. Now the service closes
  each one (pion's `GracefulClose`, which tells the other side) before it exits, and the client
  ends a connection whose data side the other end closed. Measured: after a service restart
  the old connection was gone in 0.2 s and the next call worked at once. A PC that crashes or
  loses power cannot tell anyone; there the MCP waits out the 25 s, then makes a new connection
  and sends the command once more (it never ran), about 30 s in all.
- A command that waited for its turn at a PC could get it and then time out after 60 s without
  having run. Two clients, a local pipe and a UDP forwarder that drops packets: with a healthy
  path the waiting itself never failed (72 of 72 rounds, waits of 5 to 90 s, started 0.1 to 0.8
  s after the turn). A path cut without a word was known to be dead after 26 to 30 s, and a
  command written to it before that was reported lost though it never ran. With 30 to 50% of the
  packets lost, ICE keeps finding the path alive while SCTP doubles its wait before each resend,
  up to 60 s, so 3 of 16 commands sat unsent until their time was over, and the PC could not say
  so. So the MCP now asks a PC it has not heard from for 5 s whether it is there, one round
  trip, before it sends a command to a PowerShell started ahead (`settled` in
  `mcp/src/meshless_mcp/link.py`), and takes a new connection if this one ended meanwhile. After
  that a cut path no longer lost the waiting command. It cannot mend a lossy path, where one of
  the next 5 commands at 30 to 50% loss still timed out unsent. With SCTP's wait held to 2 s
  (pion's `SetSCTPRTOMax`) at both ends, all 8 such commands ran, 1 to 20 s after the turn. See "Lossy lines".
- The other way round, the MCP killed its forward when it ended, and a killed one cannot tell the
  PC: the session stayed open there until the path had been silent for about 30 s, and was logged
  `disconnected`, `failed`, `closed`. Ends without the MCP's own shutdown (ctrl-break, a killed
  process) were clean all along: Windows closed the forward's stdin, at which it says goodbye.
  Now the MCP ends it that way too. Measured locally until the PC's `closed`, before and after:
  the chat closing stdio 29.8 and 0.9 s, a shared copy ending for new code 32.9 and 2.6 s (its
  own ending included); the goodbye takes about 10 ms. Killing the forward itself (a kill of the
  whole process tree) or losing the PC or network still leaves only the 30 s.
- After a restart of Windows the service was up 7 s after boot and back in the hub at once.
  The screen showed the lock screen before anyone signed in, Ctrl+Alt+Del opened the PIN box,
  and a command as the user said that no one was signed in instead of running.
- Running as the person at the screen: MeshCentral's agent never does it (its "user" commands
  run as SYSTEM moved into the user's session, so the old MCP used a scheduled task). Ours takes
  their own token (`WTSQueryUserToken`), environment and home folder; 0.33 s per command, and a
  timeout still ends everything it started. Starting it from a process inside a job failed with
  "Access is denied": a job cannot take a process of another session. The service has no job,
  so the SSH server starts it directly.

### A slow call through the MCP that is not the MCP (2026-12-24)

`list_devices` sometimes took 4 to 11 s, and it looked like a first call after idle time. It is not:
copies left alone for 1, 5 and 15 minutes answered in 0.3 to 0.4 s, the same as a copy in use at
the same moment, with no page read back from disk. `run_command` over an open connection took
about 0.1 s after 5 minutes, and 0.34 s after 15, when the ready PowerShell has been closed.

- In the one slow call caught by stage, 4.2 of 4.4 s were the TLS handshake with the hub. Plain
  handshakes without our code stalled up to 8 s, to unrelated sites at the same moments.
- Windows' own counters (`SIO_TCP_INFO`) showed 0 bytes sent while they waited, and no resends: the
  request was held inside the laptop. Same hosts at the same time: port 443 stalled, 853 and 8443
  did not (80 stalled too, in another run). During the stalls the antivirus service used less than
  half its usual CPU. That points to its web filter; switching it off, the final proof, was not tried.
- The Python client adds 0.1 to 0.9 s to the first call of a process: it loads `jsonschema` then.
- First calls to a PC not connected yet took 5 to 18 s (2026-12-25), though one connection without loss
  takes about 2 s. The laptop's weak Wi-Fi lost about 30 % of pings to its own router; the slow steps
  were longer by about 1 s each, which fits resend timers (no packet capture was taken).

## Installing and removing

- After a service stops, Windows reports it stopped a moment before its process ends and lets
  go of the exe; replacing the exe at once failed. The uninstaller waits for the processes of that
  exe before it deletes the folder.
- Windows will not overwrite or delete an exe that a process runs, but lets it be renamed. An
  update used to take the service out of Windows before putting the new exe in place, so an exe
  it could not replace left the PC without MeshLess. Measured on a store PC with a process of the
  exe that had not ended (started suspended): "Cannot create a file when that file already
  exists", and no service. Updates now rename the old exe aside, put the new one in its name and
  restart the service, which stays registered: with that process the update went through (the
  renamed exe is deleted once it ends); with the exe held open without delete sharing, as a
  scanner may, it failed and the old exe ran again; a new exe that did not start as a service
  was swapped back for the old one (Windows logged event 7009, "timeout waiting for the service
  to connect", 30 s after that attempt, with the old one long running again). The swap waits for
  the stopped service's process to end before it starts the next program.
- Undoing an update, measured on a store PC (Windows 10) with three bad versions: one that never
  reached the hub was undone by the check at 240 s, the PC out of reach for 244 s; one that exited at
  once (4.3 s) and one that crashed as the service started (6.5 s) by the installer itself.
- An undone update used to put only the program back: the scripts beside it stayed the new release's,
  the uninstaller and `lib.ps1` among them, which `tools/keys/` runs. An installer that died before it
  registered the check left no program. The program and its scripts are now one set, put aside and put
  back together, with the check registered first (CI, `install/tests/set.Tests.ps1`).
- The check of an update sees a program that dies some seconds after it started, once or at every start:
  Windows shows the service stopped with exit code 1067 for the 5 s until it starts it again. A PC
  restarted during the check used to hide it: the new run of the check never saw the service running,
  so it ignored the 1067, and the hub line from before the restart had the update kept. A program that
  ends before it answers Windows even leaves exit code 0, as a person's stop does. A service that never
  ran during the check now counts as a fault (CI, `install/tests/install.Tests.ps1`).
- The restart Windows queues for a crashed service (5 s, `restart/5000`) comes even when the service was
  started and stopped by hand since; neither new failure actions nor disabling it and enabling it again
  cancels it. PowerShell's `Stop-Service` looks every 250 ms, and when after 2 s it never saw the service
  stopped it says "stop failed" (`StopServiceFailed`). Measured on Windows Server 2022 and 2025: called
  0.16 to 0.24 s before that restart was due, by a program that takes 0.1 s to stop, it failed 12 times
  of 12, though the program had ended and Windows had started a new process. It says the same while the
  service is still starting (`START_PENDING`), when Windows refuses a stop (error 1061). An update
  failed so in CI. One whose old program Windows started again between the stop and the move was worse:
  it said it was kept, and the old program ran on. The installer now waits for a start to end, takes a
  stop for done when that process no longer runs the service, and stops the service again once the new
  program is in place (CI, `install/tests/stop.Tests.ps1`). Left: such an old program may reach the hub in
  the second before the move, which hides a new one that never does.
- A service deleted while another program has it open (as the Services window does) stays,
  stopped, with `DeleteFlag` 1 in its registry key, until the last handle closes; it cannot be
  started (error 1058), and kardianos/service's install says "service MeshLess-pipe already
  exists". The old update failed so with such a handle open. One deleted while it runs goes the
  moment it stops, when nothing else holds it. The installer stops it, and when it is still
  there says what to close.
- Windows can refuse to delete the service (`sc sdset` without the right `SD` does it, error 5). The
  uninstaller told the hub first, so the service stayed installed while the hub refused the PC's
  key for good, and the PC could not be reached. It now deletes the service while it runs, stops
  it, then tells the hub: refused, it changes nothing (CI, `install/tests`).
- Windows PowerShell started with `DETACHED_PROCESS` (no console at all) exits at once with code
  0 and runs nothing; the uninstaller, which must outlive the service, is started with
  `CREATE_NO_WINDOW`.
- Any signed-in user may make a folder in `C:\ProgramData` (`Users: (CI)(WD,AD)`), and a folder
  an installer makes there takes that grant until it is protected. Measured on a store PC as a
  non-elevated user: after the installer reset the DACL of a `MeshLess` folder the user had made
  first, the user, still its owner, granted itself access again and read the token, and the
  admin key it had planted in `pipe.json` was kept. So the installer stops unless SYSTEM or the
  Administrators group owns the folder and all it holds.
- In Windows PowerShell run as SYSTEM, `[IO.Path]::GetTempPath()` is `C:\Windows\Temp`, where
  users may create files (`Users: (CI)(WD,AD)`) and own them; only Go's `os.TempDir` gives
  `C:\Windows\SystemTemp`. A user made the file an update was about to write there, rewrote it
  after SYSTEM wrote it, and SYSTEM ran the user's code. Updates work in `%ProgramData%\MeshLess`.
- 32-bit Windows PowerShell on 64-bit Windows sees `C:\Program Files (x86)` as
  `$env:ProgramFiles` and its own branch of `HKLM\SOFTWARE` (`WOW6432Node`): the installer refuses
  it, and the site's installer hands over to the 64-bit one (`Sysnative`).
- Windows PowerShell 5.1 reads a file without a byte order mark in the ANSI code page: `pipe.json`
  (UTF-8) is read as UTF-8, or every install mangled a non-ASCII admin key and added it again.

- GitHub's API answers 60 calls an hour without a sign-in, counted per public address, so for all
  PCs behind it and everything else there that asks. A real install failed with 403 when others had
  used them up. A release's program at `github.com/<repo>/releases/download/<tag>/` is not behind that
  API: an install told the tag and the SHA-256 makes no API call (`install/release.ps1`), and a
  rollout asks once for all its PCs.

### On a real store PC (2026-12)

Each flow run once for real on a Windows 11 Home PC whose user is an administrator under the
default UAC, execution policy left at its default (`Restricted`).

- Chrome kept the site's `.ps1` back: an unconfirmed `.crdownload` until the person chooses to keep
  it, recorded as a dangerous file type (`DANGEROUS_FILE`), even on a computer that had used the
  site for days. A kept download gets the Mark of the Web (`ZoneId=3`); with `-ExecutionPolicy
  Bypass` PowerShell ran it without a prompt, and SmartScreen is not asked about a script run this
  way. The dialog now tells the person to keep the file.
- The Win+R line, run as that user, opened the UAC prompt (`consent.exe`) for the elevated window,
  as designed. Answered yes, the install took 6 s: release downloaded and its SHA-256 checked, the
  service running and in the list with its version, the file deleted.
- Run from a mapped network drive (a share mapped as `M:` in the user's session), the installer
  did nothing: its elevated window closed at once. The administrator's process is of the other,
  linked logon, which does not have that session's mapped drives (`Test-Path M:\` was False in
  it, `EnableLinkedConnections` unset), so `-File M:\...` failed with "The argument ... to the
  -File parameter does not exist" and exit code -196608. The installer now has the administrator
  read a copy in the user's own temporary folder.
- That folder is open to the person's other programs, also while an administrator's process of the
  same account uses it. Measured in CI (`install/tests/from-site.Tests.ps1`): an ordinary user who
  replaced the copy before the "yes", or `lib.ps1` in the temporary folder during the install, had
  their own code run as administrator. The copy is now checked against a SHA-256 on the elevated
  command line and run from memory, and the scripts run from a folder in `C:\Program Files`. What
  this cannot stop: a program that changes the downloaded file before the person starts it.
- Windows PowerShell 5.1 logs a script it deems suspicious, whole, as event 4104 (Warning) in
  `Microsoft-Windows-PowerShell/Operational` with no policy set, and that log is readable by every
  interactive user. The installer was logged so, with the PC's token in it. The file now carries no
  secret: the PC makes its own key and asks to join (`docs/protocol.md`, "Adding a PC by approval").
- The classic "Windows PowerShell" log keeps the whole command line of every PowerShell start:
  events 400, 403 and 600 carry it as `HostApplication=...`. Its channel access grants read to
  interactive users (`(A;;0x3;;;IU)`) and to Event Log Readers. A store PC set up by hand with
  `install.ps1 -DeviceToken <token>` held its token in 24 such events, readable by any signed-in
  user; the log was cleared. The site's installer passes no token on a command line.
- The list did not show the new PC as connected until it was reloaded; the page now waits for it
  on `GET /api/devices/connected`.
- Removing from the site: the PC was uninstalled and off the list within 2 s;
  `MeshLess-uninstall.log` in `C:\Windows\SystemTemp` (SYSTEM's temporary folder on Windows 11).
  Where Windows has no `GetTempPath2`, SYSTEM's temporary folder is `C:\Windows\Temp`, in which
  every user may create files: a log under a fixed name there could be planted first as a link to
  a file SYSTEM then overwrites. The log is now `uninstall.log` in a new
  `MeshLess-uninstall-<random>` folder there that only administrators may open
  (`pipe/internal/leave/logfile_windows.go`).
- Uninstalling at the PC: `uninstall.ps1` run in an administrator terminal stops at "running
  scripts is disabled on this system"; with `powershell -ExecutionPolicy Bypass -File` it told the
  hub, removed everything, and the list showed the PC as uninstalled with the time.

## Moving files (2026-12)

Measured between a home laptop on Wi-Fi and a store PC, round trip 13-16 ms, through the MCP.

- The store's line: 11.2 MB/s down and 1.29 MB/s up over TCP (Cloudflare's speed test, both
  PCs the same). Its upload queue adds 200-450 ms to a ping when full; its download queue none.
  The home line carried 10.65 MB/s to the store, though its own upload tests to Cloudflare
  said 1.7-5.5 MB/s: test the path between the two, not each side against a third.
- One large file runs at about 95% of TCP on a quiet path, which is WebRTC's ceiling: pion's
  SCTP packets are at most 1191 bytes (a constant in pion/webrtc) inside DTLS and UDP, so about
  91% of each IP packet is data, against 96% for TCP. Into the store 10.0-10.65 MB/s (200 MB),
  out of it 1.18-1.20 MB/s. The SSH, SFTP and bridge windows are never the limit.
- Many small files were far below the line. asyncssh's recursive copy takes one file at a time
  and each costs 3-4 round trips (open, write or read, close): 320 files of 16 KB took 15.7 s up
  (0.33 MB/s) and 19.5 s down. The MCP now walks the folder itself and keeps 32 files in flight,
  each still copied by asyncssh (`mcp/src/meshless_mcp/transfer/tree.py`): 1.2-1.4 s up, 5.5 s
  down (72% of the store's upload). On an emulated link 16 in flight was 30% slower uploading
  and 64 no faster than 32. More SFTP sessions in parallel did not help.
- In 2026-12, from a home PC at a 24-26 ms round trip, 320 files of 16 KB took 1.6-1.75 s up and
  2,000 of 512 bytes 6.9-7.4 s. pkg/sftp's server was not the limit, though it closes every file
  on one worker: in a Go benchmark on that PC it took 0.41 ms a file, and at a 15 ms round trip
  with 32 in flight 807 ms for the 320 (750 the round trips alone). asyncssh's `put` was: four
  round trips a file (it first asks whether the target is a folder, then opens, writes, closes),
  and one more for the rename. A file that fits in one write is now opened, then written and
  closed without waiting between the two (`transfer/replace.py`); pkg/sftp closes only after
  the writes before it and answers in order, so a failed write or close still fails the upload.
  320 files 1.27 s, 2,000 files 3.95-4.06 s. With 64 in flight instead of 32: 0.94-1.18 s and 2.6-3.3 s up,
  and downloads 6.5-6.9 s instead of 8.0-9.1 (320) and 8.3-12.9 instead of 14.5-16.7 (2,000).
- asyncssh's `makedirs` tries each folder from the drive down, two round trips each, even when
  all exist (215 ms); an `isdir` first makes one 1 KB `upload_file` 134 ms instead of 351.
- pkg/sftp's `WindowsRootEnumeratesDrives` (`/` lists the drives) is not used: its `stat` of
  `/` fails (v1.13.13 serves STAT with `os.Stat` of `\\.\`, only LSTAT knows the drive list), so
  `makedirs`, which stats `/` after its `mkdir` fails, would fail every upload to a new folder.
- Other traffic on the same lines slows a transfer more than it would slow TCP. pion's SCTP sends
  each window as one burst (no pacing) and grows it Reno-style, by one packet per round trip:
  traced uploads lost runs of 4-23 packets at a time and each run halved the window, so uploads
  ranged 2-10 MB/s while TCP into the store measured 10-11 MB/s at the same moments. An upload
  while a download runs crawls at 1-5 MB/s: its acknowledgements wait, and are dropped, in the
  store's full upload queue.
- A download also delayed the screen: the bulk window (`bridge.Bulk`, 1 MB) let that much wait
  unacknowledged, and the store's router queued it. Fixed for while a screen is watched, below.
- Tried and rejected on an emulated link (pion's `vnet`: 13 ms, 90/10 Mbit/s, the queues above):
  a 4 MB SCTP receive window and larger congestion-avoidance steps (`SetSCTPCwndCAStep` 16 and
  64 KB) did not speed an upload during a download (1.22 MB/s against 1.21, 1.18 and 0.93) and
  slowed a lone upload (6.8 MB/s against 4.2-5.9 and 2.4-2.9). pion's defaults stay. The fix is
  pacing or a delay-based congestion control, which pion/sctp lacks (pion/sctp#458 is open);
  a smaller fixed window would cap fast or distant paths instead.

### Lossy lines (2026-12-25)

pion's SCTP doubles its wait before each resend, up to 60 s, and keeps the long wait until some data
gets through at the first try. ICE's checks meanwhile keep the connection up, so a command could
sit unsent for a minute on a line that worked again. `resendAtMost` (`pipe/internal/peer/peer.go`)
holds that wait to 3 s. Measured with pion's `vnet` on a virtual clock, both ends the same:

- Data sent into a 20 s outage arrived 11 s after it ended; now within 3 s.
- 300 commands of three round trips each, 60 ms round trip. At 30% loss: 99 of 100 done within 61 s
  before, 15 s now. At 50%: median 50 s and 141 of 300 over a minute before; median 7 s, the worst
  47 s now. At 70%: 291 of 300 over a minute before, 63 now. About as much was sent as before.
- The resend wait belongs to the sender, so a new pipe with an old one gains less: at 50% loss 87 of
  300 took over a minute.
- Files, in MB/s: no difference without loss (8.77 on a 10 MB/s line, 1.10 on 1.2, 2.50 at a 300 ms
  round trip, 0.14 at 800 ms), 0.70 at 1% loss before and after, 0.062 before and 0.066 now at 10%.
  At 30% they stay useless: 0.0001 before, 0.0016 now.
- Why not lower: pion holds its measured wait to the limit too, so a round trip above it makes every
  packet cross twice and stops the window from growing. At a 2.5 s round trip a limit of 2 s cut a
  file from 0.044 to 0.0009 MB/s; 3 s changed nothing. A full line does not count: its queue
  reached 11 s (0.1 MB/s) with nothing sent needlessly, since acknowledgements kept coming. Only
  something idle beside it on another connection may be sent twice, once the queue passes 3 s
  (a megabyte on a line under about 0.35 MB/s).
- With 2 s the association would also give up after about 17 s of an opening (pion resends that 8
  times), before the pipe's own 20 s limit for a direct path; with 3 s after about 24.
- Chrome's WebRTC holds the same wait to 3 s (`kMaxTimerBackoffDuration`), for the same reason.

### Skipping, packing and going on (2026-12-18)

Measured from the laptop to an office PC (not a store one), through the MCP, before and after
`mcp/src/meshless_mcp/transfer/` (upload then download, seconds):

- A 16.8 MB text log, packed to 0.51 MB: 13.6 and 18.5 before, 5.7 and 4.2 after.
- A 13.6 MB exe, packed to 5.5 MB: 6.8 and 15.8 before, 11.4 and 9.4 after. Timed step by step
  the packed upload is 3.0 s (pack 1.2, send 1.3, unpack on the PC 0.5) against 3.6 s for
  asyncssh's own put, so the 11.4 was the link's ups and downs, not the packing.
- A 37.9 MB zip, not packed (its samples save under a fifth): 15.4 and 46.7 before, 18.1 and 35.7
  after.
- A 93.4 MB exe, packed to 35.9 MB: 42.2 and 94.3 before, 21.0 and 37.2 after.
- The same file again, already there unchanged: 1.0-1.8 s up, 2.4-3.6 s down for any of them,
  mostly the PowerShell call that hashes it on the PC.
- A download cut after 12 s kept an 8 MiB part; the next try went on from byte 4,194,304 (one
  chunk back, `pump.start`) and the file matched. An upload cut midway went on from 32 MiB.
- Limits in MeshLess-pipe, left as they are: its SSH server offers no compression (Go's
  x/crypto/ssh has only `none`), so packing is done by the MCP and PowerShell around SFTP; and
  pkg/sftp offers no hash extension (`check-file`, `md5-hash`) or `limits@openssh.com`, so the
  PC's hashes come from a PowerShell call and asyncssh stays at 16 KiB requests, 128 in flight.

### A download while the screen is watched (2026-12)

- The cause is the store router's upload queue, not this side: during a 20 MB download a ping
  from the store PC took 75 ms against 7 idle, and a small SSH round trip on another peer
  connection 205-342 ms against 20. The browser's screen is its own peer connection, so data
  channel priority could not help (pion/webrtc also fixes every channel at normal priority and
  does not pass pion/sctp's RFC 8260 stream schedulers through), nor could a smaller window on
  the same connection only.
- While any screen is sent from a PC, its bulk channels limit what waits unacknowledged the
  way LEDBAT does (RFC 6817, target 25 ms of queue): the delay from writing to being
  acknowledged, against the lowest seen (`pipe/internal/bridge/delay.go`). pion's smoothed
  round trip was too slow a signal: RFC 9260 samples it once per round trip and averages 1/8
  of each sample.
- Always on, it cost 7-13% of a download's speed on a noisy home line: a round trip cannot tell
  a queue on the way back from its own (RFC 6817 section 3.1 uses one-way delay for that). So
  with no screen watched the old megabyte stays: 1.18 MB/s before and after.
- Measured on a store PC through the MCP, 20 MB downloads, before and after on the same hour:
  a small round trip during the download 61-73 ms median (was 205-219); a 160 KB screen update
  390 ms (was 0.6-1.8 s; 165-180 idle); download 0.94-1.08 MB/s with a still screen open
  (1.20), 0.45-0.77 with that 160 KB update asked for every 100 ms (1.04). A busy screen is
  limited by its own 32 KB window over the round trip, so it gets more of the line the shorter
  the queue. On the emulated link a small round trip during a download took 58 ms median (244
  with a 600 KB router queue, 553 with 2 MB), and an upload during a download with a screen
  watched ran 3.44 MB/s (0.52).
- After v0.8.2 was installed, on a quieter evening line: with the site's screen open and still,
  a download ran 1.18 MB/s and a small round trip during it took 44 ms median (p90 56); without
  a screen 1.19 MB/s, as before. An upload while the screen sent 200 KB updates ran 3.70 MB/s,
  screen update 222 ms (v0.8.1 back to back: 2.91 MB/s, 280 ms).
- The screen probe used before (a 64x64 update asked without `incremental`) is answered with the
  whole screen, about 160 KB, so it measures the screen's share of the line, not one round trip.
- A full screen still took about twice its idle time during a download: its fixed 32 KB window
  over the round trip, sharing the line with the transfer's. The screen's limit is now sized
  from delay like a bulk one (no fixed cap), and while the screen has more to send than its
  limit, every bulk channel in the process keeps one message waiting (`held`, `bridge/delay.go`).
  On the emulated link (10.4 Mbit/s up, 600 KB queue, 13 ms), quiet runs: a 160 KB update 137
  ms idle; during a download 206 ms asked every second and 181 every 100 ms (was 276 and 355);
  a 2 KB update 35 ms (35); the download 1.10 MB/s alone, 1.11 with a still screen, 1.09 with
  small updates (1.11, 1.11, 1.09), 0.65 with the 160 KB update every 100 ms (0.81), which is the
  screen taking the line it asks for.
- With v0.8.13 on a store PC through the MCP, 20 MB downloads at night: the whole screen (228
  KB) asked every 100 ms took 264-278 ms median during the download (p90 290-321), against 218
  idle (before: about 0.4 s against 0.2). A small update, the pointer's 4 KB shape sent when a
  pointer move changes it, took 50 ms median during the download (p90 86, max 190), against 25
  idle. The download ran 1.07-1.10 MB/s alone, 1.00 with the small updates, 0.34-0.51 with the
  whole screen every 100 ms.
- The pointer is not in the picture (`screen/cursor.go`), so moving it changes no tile: a probe
  for one small update must move it between places with different pointer shapes and ask for
  the VMware cursor pseudo-encoding.

## The screen

- noVNC 1.7 takes an `RTCDataChannel` in place of a WebSocket. The screen server speaks first,
  so the channel must be handed to noVNC in the task it opens in, or the screen stays blank.
- noVNC reads what it was sent only when new data arrives. A server that sends its version and
  its security types together leaves noVNC stuck at "connecting"; each step must wait for the
  viewer's answer.
- The screen moved from TightVNC into `MeshLess-pipe` (2026-12), as MeshCentral's agent does it:
  one program and one service per PC. Measured at 1920x1080 over the direct path: the first
  full picture is about 370 KB (JPEG) in 0.4 s, and later updates send only the changed tiles.
- Faster screen (2026-12), measured on a 1920x1200 laptop through a local harness that emulates
  the bridge and a 10 Mbit/s, 13 ms link (the store's measured upload and round trip), with a
  noVNC-like client. Old: GDI every 100 ms, one update per request, a 1 MB send window. New:
  Desktop Duplication, continuous updates, a 32 KB window, adaptive quality.
  - A small change on a still screen reaches the viewer in 38 ms median (p90 44), was 90 ms
    (p90 153). The helper idles at 1% of a core, was 37%.
  - While a 1200x700 area scrolls: 25 updates/s using the whole link (1.1 MB/s), was 5.4/s and
    0.37 MB/s; a small change elsewhere shows in 77 ms median, was 153 ms.
  - The same new helper behind the old 1 MB window: 740 ms median. Pacing by what waits in the
    channel, not only pushing, is what keeps the screen current on a slow upload.
  - Unlimited link: 60 updates/s and 35 ms, was 9.5/s and 122 ms; the helper then uses about
    1.25 cores, mostly JPEG.
  - Per frame: a Desktop Duplication copy with swizzle about 4 ms, the tile compare 1-3 ms, a
    whole screen as JPEG at 80 on all cores 13-24 ms (Go's `image/jpeg` on one core: 43 ms at
    1080p). jpegli through WebAssembly (`gen2brain/jpegli`, pure Go) was slower (57 ms) and
    larger; libjpeg-turbo needs cgo. Go's encoder stays.
  - Windows 11 reported no move rectangles on that laptop, neither for a moved window nor for a
    scrolled list (500 frames), so CopyRect is rarely used; it costs little and is kept.
  - The CPU cap (`pace.go`: half a core of the helper's own CPU time, 30 updates/s): busy
    content redrawn every 16 ms went from 26.9 updates/s at 99% of a core to 16.9/s at 50%.
- The same on a store PC (2026-12-17; i5-13400, 1080p, Intel UHD 730), through the site, old
  (v0.7.0) and new (v0.8.1) swapped back to back on the same windows; round trip 13-30 ms.
  Helper CPU is the session-1 process only (the service's own share includes the measuring
  command).
  - A key typed into the Run box shows in 48 ms median (p90 70), was 126 ms (p90 189), both
    at a 10-13 ms round trip; on a jittery 30-80 ms one, 62 ms against 74-78 ms.
  - A dragged small window: 23 updates/s, 0.37 MB/s, helper 8-11% of a core; was 4.4/s,
    0.12 MB/s, 3%. A scrolled Explorer list: 20-22 updates/s, 0.5-0.6 MB/s, 10%; was 4.5/s,
    0.25 MB/s, 3%. Idle with a blinking caret: 0%, was 6-10%.
  - Desktop Duplication works as SYSTEM on the Ctrl+Alt+Del screen and the UAC prompt (shown,
    keys reach them, Esc returns in about 0.1 s) and on a PC with both Intel and NVIDIA
    graphics; no store PC fell back to GDI.
  - Counting updates in noVNC: `Display.flip` runs twice for one update while JPEG decoding is
    queued, so count `_framebufferUpdate` calls that return true instead. Flips made one
    measurement read as pairs of updates 1-2 ms apart; the 30/s gap now counts from the last
    frame rather than the last ask, which is the stricter rule either way.
- Two viewers at once (2026-12-17, the same store PC, v0.8.4): each gets its own helper; both
  pictures stay live and input from either reaches the PC. A large window dragged from one tab
  showed 20.5 and 20.7 updates/s in the two tabs, 19.8 with one viewer; each helper used 5-34%
  of a core. The CPU cap is per helper (`pace.go` reads its own process's time), so n viewers
  may use up to n halves of a core together; with one viewer at a time the usual case, it stays.
- A closed tab told the PC nothing (the browser sends no close for it): its helper ran on for
  26 s, until the path timed out. The site now ends the screen on `pagehide`, and the helper
  ends at once, as with the Disconnect button.
- The lock screen (Windows 11 23H2, same day): Win+L from the site locks the PC; Desktop
  Duplication shows the lock screen and its clock as it changes; the site's Ctrl+Alt+Del shows
  the sign-in box 0.13 s later, and when that times out the lock screen comes back, still
  shown. No GDI fallback and nothing in the log across the desktop switches; the helper idles
  at 0% on the lock screen.

## The clipboard (2026-12-17)

- noVNC 1.7.0 sends Unicode only through RFB's Extended Clipboard, and only once the server has
  sent its *caps*; otherwise `clipboardPasteFrom` sends ISO 8859-1 with `?` for anything above
  U+00FF, so Hebrew needs the extension. Its own quirks, read in `core/rfb.js`: it answers a
  *notify* with a *request* at once, starts a new zlib stream for each *provide* and flushes it
  without ending it (so read only the sizes the stream announces, never to its end), ignores
  the sizes in *caps*, and its *caps* lists text only by accident (`{extendedClipboardFormatText:
  0}` makes `1 << NaN`, bit 0). The spec recommends 0 bytes unasked: "it is recommended to set
  all sizes to 0 bytes to force all clipboard updates to be sent in the form of a *notify*
  action" ([rfbproto](https://github.com/rfbproto/rfbproto/blob/master/rfbproto.rst#extended-clipboard-pseudo-encoding)).
- The paste keys reach the PC before the text: the viewer sends *notify* and Ctrl+V together,
  and the text comes only after the helper's *request*, a round trip later. The helper therefore
  holds the input that follows a *notify* until the *provide*; without that the first Ctrl+V
  pasted the PC's old clipboard.
- Chrome 159 on Windows: Ctrl+V with the focus on noVNC's canvas (nothing editable) fires
  `paste` on the canvas with the clipboard's text, no permission asked, before the next task,
  provided noVNC never sees the keydown (it cancels it, and with it the paste). So the site
  reads the clipboard only where no `paste` comes. Writing (`writeText`) while the page has the
  focus needs no prompt. MDN: Chromium "Writing requires either the `clipboard-write`
  permission or transient activation"; Firefox and Safari: "Writing requires transient
  activation", and a read outside a paste "triggers a user prompt in the form of an ephemeral
  context menu with a single 'Paste' option" ([Clipboard API](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API#security_considerations)).
- Windows: `AddClipboardFormatListener` works on a message-only window, and the helper (SYSTEM
  in the person's session and window station) shares that person's clipboard. A copy made by
  .NET (`Set-Clipboard`) empties the clipboard first, so a change with no text comes just before
  the one with the text; a clipboard left with no text is therefore not announced.
- Live on a store PC (v0.8.7 through the site, Chrome): three lines of Hebrew, English and
  Russian copied here pasted whole into Windows 11 Notepad with one Ctrl+V (its text, read with
  `WM_GETTEXT`, equal to the copy); one line and then all three selected there and copied with
  Ctrl+C were each this computer's clipboard within a second.

## The site (2026-12)

- The page's language cannot come from the Google account: with `locale` listed under the Access
  Google login's OIDC claims, `get-identity` still had `"oidc_fields": {}`, because Google's ID
  token carries no `locale`. Google's discovery document
  (`accounts.google.com/.well-known/openid-configuration`, 2026-12-17) lists no `locale` among its
  `claims_supported`; Google's userinfo endpoint and People API need a Google access token, which
  Access does not hand the app; `Accept-Language` is the browser's language, which the page already
  reads. So the claim was taken off the login again, and the browser's language decides unless
  the picker was used.
- Access's sign-in cookie set to `SameSite=Lax` (2026-12-17): `/cdn-cgi/access/authorized` sets
  `CF_Authorization=...; SameSite=lax`; Google sign-in, the PC list, a PC's screen and
  `wss://<site>/ws/client` all work with it.
- Cloudflare TURN's use is readable from GraphQL (`callsTurnUsageAdaptiveGroups`,
  `sum { egressBytes }`, filtered by `date_geq`) with a token that has Account Analytics Read; a
  range wider than `4w4d` is refused. Turning TURN on means activating Cloudflare Realtime, whose
  page asks to agree that the card on file is charged for use past the free limits.
- Keyboard Lock (`navigator.keyboard.lock()`) exists only in Chrome and Edge, holds only in a
  full screen the page asked for, and ends when Esc is held for two seconds. Ctrl+Alt+Del and
  Win+L on the viewer's own Windows never reach a page. On the PC, `SendInput` ignores both, so
  the helper carries them out itself (the service's SAS, `LockWorkStation`).
- The Windows key (Chrome 159 on Windows 11, 2026-12-17, the key pressed by `SendInput` as a
  keyboard does): on a page without the lock, the page gets `keydown Meta` but never its
  `keyup`, no `blur` either, and this computer's Start menu opens; with the lock in a full screen
  the page asked for (an element's, not only the document's), the page gets Win and Win+R down
  and up and nothing opens here. Chrome does it with a `WH_KEYBOARD_LL` hook that takes only
  Ctrl, Alt and Win ([modifier_keyboard_hook_win.cc](https://source.chromium.org/chromium/chromium/src/+/main:ui/events/win/modifier_keyboard_hook_win.cc):
  "only engaged when our window is fullscreen and focused"), installed only while the page is in
  full screen ([keyboard_lock_controller.cc](https://source.chromium.org/chromium/chromium/src/+/main:chrome/browser/ui/exclusive_access/keyboard_lock_controller.cc)
  unlocks when `!web_contents->IsFullscreen()`); the spec: "only valid when the a
  JavaScript-initiated fullscreen is active. During F11 fullscreen, no Keyboard Lock processing
  of keyboard events will take place" ([Keyboard Lock](https://wicg.github.io/keyboard-lock/)).
  noVNC 1.7.0 never calls `keyboard.lock()` and sent that lone press on, so Win stayed down on
  the PC (noVNC [#1799](https://github.com/novnc/noVNC/issues/1799): the browser sends no
  release). Others offer the key as a button: noVNC's extra keys, MeshCentral's key menu, and
  Microsoft's web RDP client maps Alt+F3 to it.
- With the QEMU Extended Key Event, keys from a computer keyboard arrive as scan codes and
  follow the PC's layout: to type Hebrew there, switch the PC's layout, not the viewer's.
- Phones: on-screen keyboards report no keys (Android: keyCode 229), so text is read from a
  hidden field's changes, as noVNC's client does; noVNC's `Keyboard` on the same field takes the
  keys that are named (a Bluetooth keyboard) and stops them, so no key is sent twice. For a
  character in its keysymdef table noVNC sends the old X11 keysym (Cyrillic 0x06xx, Greek 0x07xx,
  Arabic 0x05xx), which the helper maps back from the same table. noVNC has no local zoom: a
  pinch reaches the PC as Ctrl+wheel.
- Typed text that showed late in the new Windows 11 Notepad was how the keys were injected
  (tested 2026-12-17): a low-level keyboard hook on the PC saw every key `SendInput`ed within
  about 0.1 s of the viewer sending it, in order, yet with the keys injected all at once Notepad
  (`RichEditD2DPT`) took some only when later ones came, and Ctrl+W not at all; a classic Edit
  control (the Run box) got the same keys at once. The pipe now sends key events at least 8 ms
  apart, as a USB keyboard does (`pipe/internal/screen/input/pace.go`, PR #50), and Notepad takes
  each key as it comes. To check what a control really got, read its text on the PC
  (`WM_GETTEXT`), not the picture.
- A file over 4 GiB (4,399,837,241 bytes) goes both ways through the site with the same size and
  SHA-256 (2026-12-24; one run on a GitHub Windows runner, Chrome 159 headless, hub and pipe on
  the same machine, OPFS in place of the "save as" window): up in 213 s, down in 527 s, private
  memory at most 54 MB in the pipe and 130 MB in the page. The shown progress and time left were
  right past 2 GiB both ways and past 4 GiB on the way down. A cancel past 2.2 GiB left no
  `.meshless-part` file, no lock, and gave the disk space back.
- A browser that is killed during an upload is not a cancel: its `.meshless-part` file stays, and
  was locked for about 24 s, until the pipe saw the connection fail (same day, on a laptop).
- GitHub's Windows runners have a desktop the installed service can capture (1024x768), which is
  what the screen test in `e2e/` relies on.
