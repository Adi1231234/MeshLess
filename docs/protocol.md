# Protocol

How the parts talk to each other: the one place for the hub's routes, the signaling messages,
the data channels and the names one value goes by. Each side's code: the hub
`worker/src/signal/`, the pipe `pipe/internal/hub`, the site `site/screen/peer.js`.

## Words

- **Device** (a PC): a Windows computer whose `MeshLess-pipe` service keeps a socket to the hub.
  Its **id** (`pc-1`) is its name in the hub; its **name** is the label the site shows.
- **Client**: what reaches a device: the site, the MCP (through `MeshLess-pipe forward`), or
  `forward` on its own. Its operator is the person or program using it.
- **Hub**: the Cloudflare Worker and its one Durable Object (`worker/`). It never carries data.

## One value, several names

- Client token: the Worker secret `CLIENT_TOKEN`; a client reads it from `MESHLESS_TOKEN` or the
  file `~/.MeshLess/client-token`.
- Hub address: `MESHLESS_HUB` on a client, `hub` in `pipe.json`, `-Hub` for the installer,
  `DEVICE_HUB` for the address the hub writes into the installer it hands out.
- Device key: an Ed25519 key pair the PC's service makes itself. The private half never leaves
  the PC; the hub keeps the public half, sent as its raw 32 bytes in base64url without padding.
- Operator keys: `ADMIN_KEY` (Worker secret, one public key per line, blank lines skipped),
  `-AdminKey` (one key, or from PowerShell an array) and `admin_keys` in `pipe.json` (an array) are
  public keys. The site's installer writes `ADMIN_KEY`'s lines as `$AdminKey`, an array of
  single-quoted strings, and each becomes its own `admin_keys` entry, added to the ones already
  there without repeats; the MCP signs in with the private half of one, `MESHLESS_KEY`
  (default `~/.MeshLess/id_ed25519`).

## The hub's routes

On the Worker's own address everything but `/ws/device`, `/api/uninstalled`, `/api/challenge`
and `/ws/enroll` needs `Authorization: Bearer <client token>`; the first two take the device key's
signature, the third nothing and the last a new PC's signature (see "Adding a PC by approval").
The client token reads the list and the log and reaches the PCs; it does not manage them. Its sockets
last only as long as it does: when `CLIENT_TOKEN` is replaced, the hub starts again with the new one
and closes those the old one opened with `4001` (`worker/src/clients.ts`). `/api/enroll`
and its sub-routes, `/api/devices/restore`, `/api/devices/uninstall` and any method but `GET` on
`/api/devices` take a person signed in on the site: `403` on the Worker's own address, even with the
client token. On the site's address every request needs Cloudflare Access's signed token instead
(`worker/src/access.ts`), and one that changes something or opens a socket (any method but `GET`
and `HEAD`, or a WebSocket upgrade) also an `Origin` of the site's own address, else `403`:
Access's sign-in cookie is
`SameSite=Lax`, which still goes with requests from a page of another address on the same site
(another subdomain of the domain) (`worker/src/site/same-origin.ts`). A click inside the site shown
in such a page's frame does come from the site's own page, so no page may show it in a frame:
`site/_headers` sends `Content-Security-Policy: frame-ancestors 'none'` with every file.

- `GET /ws/device?id=<id>&v=<version>`: a device's socket, with its key's signature.
- `GET /ws/client`: a client's socket (the site, `MeshLess-pipe forward`), for one connection
  attempt.
- `GET /ws/watch`: the site's socket for hearing of changes; it only listens (anything it sends
  is ignored). On open, and each time a device connects, disconnects or a route below changes
  the list, the hub sends `{"type": "devices", "devices": [...]}`, the whole list as
  `GET /api/devices` has it; for each new log entry `{"type": "event", "event": {...}}`, the
  entry as `GET /api/events` lists it; on open and each time the list of PCs asking to join
  changes, `{"type": "enroll", "requests": [...]}`, the list as `GET /api/enroll` has it. The
  site reopens a closed one after 1 s, doubling to 30 s, at once when its tab is shown again,
  and replaces any it has at once when the browser is back on a network (`online`), so it never
  asks for the list again.
- `GET /api/ice`: the STUN servers, and TURN when configured, both sides use. TURN
  (Cloudflare Realtime) is free for the first 1,000 GB it sends a month, then charged, and has
  no spending cap, so the hub stops it itself (`worker/src/ice/`): it hands out TURN only while
  the TURN data sent today and in the 30 days before is under 800 GB, as Cloudflare's analytics
  (`callsTurnUsageAdaptiveGroups`) report it, read at most once a minute. When the use cannot be
  read the answer has no TURN. TURN credentials last 4 hours, and a relay stops when its
  credentials end, so a connection made just before the stop keeps the relay at most that long.
  Of the TURN URLs Cloudflare names, only two are handed out, in this order: `turn:` on 3478 over
  UDP and `turns:` on 443 over TCP. If either is missing, all it names are (why:
  [findings](findings.md), "Fewer relay addresses").
- `GET /api/devices`: every device: `id`, `name`, `online`, `state` (`null`, `"removing"` or
  `"uninstalled"`), `stateAt` (ISO time or `null`), `connectedAt` (when it last connected;
  `null` when it never has), `disconnectedAt` (when its socket last closed or dropped; for one
  that a restart of the hub cut, when the hub started again; for one that went silent, when it was
  last heard; `null` when none has) and
  `version` (the `v` it sent when it last connected, or `null`).
- `GET /api/events?id=<id>&before=<entry id>&limit=<n>`: the event log (see "The event log"),
  newest first: every device's, or `id`'s only; only entries older than the entry `before`, for
  the next page; `limit` 1 to 200, default 100. `400` for a bad `before` or `limit`.
- `GET /api/devices/connected?id=<id>&after=<ISO time>&wait=<seconds>`: wait for a device to
  connect. The hub holds the request open and answers with the device, as `GET /api/devices`
  lists it, the moment it connects after `after` (default: when the request came; at once when
  its `connectedAt` is already later), or `204` when `wait` seconds (default 60, at most 600)
  pass first; `404` for an unknown id, `400` for a bad `after` or `wait`. A client that needs a
  PC back (`tools/rollout/`) waits on this rather than asking again and again; the site hears of
  it on `/ws/watch` instead.
- `PATCH /api/devices?id=<id> {"name"}`: rename (trimmed, 1-64 characters, no control
  characters; `400` otherwise, `404` for an unknown id).
- `DELETE /api/devices?id=<id>`: delete it from the list (the site's "delete from the list"). Its
  key stops working and its socket closes; nothing is uninstalled. The id of a device that left the
  list, this way or uninstalled, is kept with the key it had, and no PC with another key gets it:
  a program that still uses the id means the removed PC. (Ids removed before the hub kept them are
  not known to it.) A restore puts the device back under its id all the same.
- `POST /api/devices/uninstall?id=<id>`: uninstall MeshLess from it (the site's "remove"): now
  when it is connected, else it is `"removing"` until it next connects. `DELETE` on the same path
  cancels a pending one (`409` when none is).
- `POST /api/devices/restore {"devices"}`: put devices back from a copy (`tools/backup/`): a list of
  `{"id", "name", "public_key", "state", "state_at"}`. Only adds: a device the hub has is not changed.
  Answers lists of ids: `restored`; `present`, already there with that key; `conflicts`, not added
  because the id is there with another key, or the key under another id. A removal still waiting in
  the copy is dropped. `400`, and nothing added, when any of it cannot be read.
- `POST /api/installer`: the one-file installer (`install/README.md`), `MeshLess-setup.ps1`, the
  same for every PC. Nothing is added to the list: the installer holds no secret, only the hub's
  address and the operator keys, and the PC asks to join (see "Adding a PC by approval"). `503`
  without `DEVICE_HUB` and `ADMIN_KEY`. The hub writes `$Hub`, `$AdminKey` and `$InstallFiles` above
  `install/from-site.ps1`, and with them, both or neither, `$PipeVersion = '<tag>'` and
  `$PipeSha256 = '<64 hex digits>'`: the release to install and the `digest` GitHub publishes for
  its `MeshLess-pipe.exe`, without `sha256:`. A release is published only once it holds the signed
  program, so a tag never has two digests (`tools/release/`). A deployed hub writes the release
  that was the latest when it was deployed (`worker/release/`), and the PC does not ask GitHub's
  API. A hub run with `wrangler dev` writes neither, and the PC asks, for the latest release.
- `POST /api/uninstalled?id=<id>`: the device, with its key's signature, says MeshLess is
  leaving it. Asked for by the site, the record goes; done at the PC, it stays as `"uninstalled"`
  with its key revoked.
- `GET /api/challenge`, `GET /ws/enroll`, `GET /api/enroll`, `GET /api/enroll/name`,
  `POST /api/enroll/approve`, `POST /api/enroll/reject`: see "Adding a PC by approval".
- `GET /v/<version>/<path>` (the site's address only): the site's file `<path>` as deployed in
  Worker version `<version>`, which `index.html` names every file under; kept by the browser for a
  year when it is the current version (`worker/src/site/files.ts`).

## Adding a PC by approval

This is the one way a PC is added: the hub, the site (its requests are `site/join/`) and the pipe
(`pipe/internal/serve/join.go`) each do their part.

A PC can join with no secret in its installer: its service makes its own device key, asks the
hub to join, and the site's person approves or rejects it. From then on it signs in with the key.
The hub's side is `worker/src/enroll/`.

### Signing in with the key

1. The PC gets `GET /api/challenge` (no authorization): `{"nonce"}`, an opaque base64url string
   of at most 128 characters, good for 60 s and for one use. The hub keeps nothing for it: the
   nonce carries its own end time under the hub's HMAC, and only a nonce that was used is kept,
   until it ends.
2. It signs the UTF-8 bytes of these four lines, joined by `\n` (LF), with no `\n` at the end:
   - `meshless-device-auth-v1`
   - the hub's origin, as the URL it connects to has it (`https://hub.example.workers.dev`: scheme
     and host in lowercase, a port only when not the scheme's default, no path or `/`)
   - its device id (`pc-1`), or an empty line when asking to join
   - the nonce
3. It sends `Authorization: Ed25519 <key>.<nonce>.<signature>`, its public key, the nonce and the
   64-byte signature, each base64url without padding, on `GET /ws/device?id=<id>&v=<version>` or
   `POST /api/uninstalled?id=<id>`; or on `GET /ws/enroll` to ask to join. A nonce that is not the hub's, has ended or was used, a key that is not the id's, or a
   signature that does not verify: `401`. The hub verifies with WebCrypto's Ed25519.

### Asking to join

`GET /ws/enroll?computer=<name>&user=<DOMAIN\name>&windows=<product and version>&v=<version>`
with the signature (an empty id line): the computer's name (1 to 64 characters), who is signed in
at its screen (`""` for no one, at most 128), Windows (at most 128), the pipe's version (as on
`/ws/device`). A field too long or holding a control character: `400`. The hub takes the time and
the public IP (`CF-Connecting-IP`) from the request itself.

- A key that already belongs to a device: the hub sends `{"from": "hub", "type": "approved",
  "id"}` and closes with `1000`.
- A key with a request already waiting: the socket takes the older one's place (closed with
  `4000`); the request keeps its id, its
  start and the IP it first asked from, and takes the new details.
- Otherwise a new request, logged as `enroll.requested`, while its network has fewer than 5
  waiting; else `429`. A network is one IPv4 address, or the first 48 bits of an IPv6 one, the most
  one customer is given (`worker/src/enroll/network.ts`).
- The hub keeps 20 in all. When they are taken, the newest request of the network with the most
  makes room, if that network then still has no fewer than the new one's; else `429`. The PC that
  made room is closed with `4000`, so it asks again later. The first PC of a network is therefore
  kept out only while 20 other networks have one waiting each. Anyone may ask, and the hub cannot
  tell whose PC it is, so no limit can do more.

The socket only waits: the hub passes nothing to it or from it (no signaling, no sessions), and
it is no device. The hub sends on it `{"from": "hub", "type": "pending", "request"}` on open,
`request` being the request's id, then one answer, the moment there is one:

- `{"from": "hub", "type": "approved", "id"}` and close `1000`: the PC keeps `id` in `pipe.json`
  and connects to `/ws/device` with its key at once.
- `{"from": "hub", "type": "rejected"}` and close `4001`, or `{"from": "hub", "type": "expired"}`
  and close `4001` when 24 hours passed since the request was made: the pipe asks no more until
  its service starts again.

A request lives 24 hours from when it was made, whether or not its PC stays connected; the hub
ends it at that time by itself. A PC whose socket dropped asks again as a device reconnects
(`pipe/internal/serve/retry.go`), and after `429` once an hour.

### The site's routes

Only on the site's address (Cloudflare Access and the site's `Origin`).

- `GET /api/enroll`: the waiting requests, oldest first: `id`, `computer`, `user`, `windows`,
  `version`, `ip`, `requestedAt`, `expiresAt` (ISO times), `online` (its socket is open) and
  `shared`: which of `"computer"` (the same name, case aside) and `"ip"` another waiting request
  also has, `[]` for none. The site warns of a request with anything in `shared` and asks for a
  plain confirm before approving it.
- `GET /api/enroll/name?id=<request>&name=<name>`: what approving the request under `name` (the
  computer's name when absent) would do now, changing nothing. The site shows it while the name is
  typed, and has no rule of its own for the id. `400` for a bad name, `404` for no such request.
  - `name`: the name, trimmed; `id`: the id the device would get for ever. It is made from the
    name (`Front desk` is `front-desk`), with `-2`, `-3`, ... added while the id is a device's or
    was one's with another key.
  - `generic`: the name has no Latin letter, so the id is `pc`, `pc-2`, ... and does not tell the
    PC. It is never made from the computer's name instead, which may say another PC. The site
    suggests a Latin name at approval and a rename after it, which never changes the id.
  - `numbered`: a number was added because the id is, or was, another PC's.
  - `shared`: as above. `existing`: the devices `{"id", "name", "same"}` that go by the name
    (`same` is `"name"`) or else by the computer's name (`"computer"`): as their name, their own
    computer's name when they were approved, or their id, case aside.
- `POST /api/enroll/approve?id=<request> {"name"?, "deviceId", "confirm"?}`: makes the device,
  bound to the request's key, with the name and the id that `GET /api/enroll/name` gives for
  `name`. `deviceId` is the id the person saw, as no PC gets one they did not. Answers the device
  as `GET /api/devices` lists it, and tells the PC at once.
  `400` for a bad name, `404` for no such request, and `409`:
  - when the name would now give another id than `deviceId`, or none was sent;
  - with `{"error": "confirm", "shared", "existing"?}` when `confirm` is not `true` and `shared` or
    `existing` is not empty;
  - when the key already belongs to a device.
- `POST /api/enroll/reject?id=<request>`: deletes the request and tells the PC; answers
  `{"id", "rejected": true}`, `404` for no such request. A PC that asks again later is a new
  request.

## Signaling

A message is one JSON object: `to`, `type`, and as the type needs `session`, `channel`, `sdp`,
`candidate`, `ice`, `error`. The hub keeps only those fields, sets `from` to the sender
(`device:<id>` or `client:<uuid>`), and passes it on only from a client to a device or back. It
answers a message it cannot pass on with `{"type": "error", "error": ...}`: `not JSON`, `bad message`, or
`unreachable` (with `to` and `session`) when no such socket is open. A message to a device whose
`disconnectedAt` is less than 15 s ago (`RETURN_SECONDS` in `worker/src/arrivals/arrivals.ts`)
first waits, until 15 s after it, for the device to connect again: a drop, or a restart of the
hub, takes seconds. A device's message to `"hub"` is a report for the event log, not passed on
(see "The event log").

1. The client gets `/api/ice`, opens `/ws/client` and sends `offer` to `device:<id>` with a new
   `session`, its `sdp` and that `ice` list, which the device uses too. The site also names in
   `channel` the label of the channel it opens (at most 32 characters), for the event log: the
   hub sees no channel, and the device needs none, since the channel comes with its label.
2. The device sends `answer` with its `sdp`, or `error` with the reason. Both sides send their
   `candidate`s as they find them; the pipe holds its own until its description has gone.
3. The client gives up after 20 s without a direct path (`directPathTimeout` in
   `pipe/internal/forward/connect.go` for the Go client the MCP uses, `CONNECT_MS` in
   `site/screen/peer.js` for the site; keep the two equal), and closes its socket once it has one.
   A slow hub cannot stretch the whole attempt, steps 1 to 3, past 40 s (`connectTimeout`, same
   file). The pipe's error says which step it was at and what it had to work with (how to read it:
   `docs/findings.md`, "One session found no path"). The pipe alone keeps this limit; the MCP only
   ends a pipe that hangs, 10 s later (`HUNG_SECONDS` in `mcp/src/meshless_mcp/forward.py`).

The hub's own message to a device carries `"from": "hub"`: `uninstall`, which a device obeys
from no one else. The pipe's sockets send `ping` every 25 s; Cloudflare answers `pong` without
waking the hub, and a pipe that hears nothing for 50 s takes its socket as dropped. The hub, on each
request and each message to a device, ends the socket of every device whose last ping is over 90 s
old (`worker/src/presence.ts`): a line that dies without a close tells it nothing, so between two
such moments an open page can still show that device online. The hub closes a device's socket
with `4000` when the same id connected again, `4001` when the device was deleted from the list
or uninstalled, and `4002` when it went silent. The pipe reconnects at once after a dropped socket
or `4002` (the first in 2 minutes), after `4000` in a minute and longer each time up to an hour, and
after `4001` or a refused sign-in
(`401`) once an hour (`pipe/internal/hub/ended.go`, `pipe/internal/serve/retry.go`). A hub it
cannot reach, or that drops the socket again within those 2 minutes, it tries again after 1 s,
then after twice as long each time up to a minute, and once this PC's network changed and was then
quiet for 1 s (`pipe/internal/serve/reconnect.go`).

## The event log

The hub keeps what happened to each device, and who did it, in its own SQLite
(`worker/src/events/`): 90 days, and at most the last 20,000 entries of each
device and 100,000 in all (counted once every 1,000 entries, so a little over at times:
`events/trim.ts`). An entry is `id` (rising),
`at` (ISO time), `device` (its id), `name` (its name then, so a device renamed or deleted since
is still named), `type`, `actor`, `session` and `detail` (an object, or `null`).

`actor` is who did it: the site's person, by the email Cloudflare Access signed them in as;
`"mcp"` for a client program, which signs in with the client token: that is the MCP's key, so
whoever else holds it (a `MeshLess-pipe forward` run by hand) is logged as the MCP too (older
hubs logged `"client"`); `"hub"` for the hub's own entries; `null` for the device itself.
Only the Worker names a request's actor: it passes it to the Durable Object in the header
`MeshLess-Actor`, which it sets or removes on every request, so a caller's own copy never counts.

- `connected` (actor `null`): `{"version", "replaced"?}`, the `v` it sent (or `null`), and
  `replaced: true` when it took over from an older socket of the same id.
- `disconnected` (actor `null`): `{"code", "reason"}`, the close code and reason; `1006` for a
  dropped connection, `4001` when the hub ended it (deleted, uninstalled), `4002` when it went
  silent (logged when the hub notices; the reason says since when). A socket
  replaced by a newer one (`4000`) logs no `disconnected`.
- `renamed` (`{"from"}`, the old name), `deleted`,
  `uninstall-requested`, `uninstall-cancelled`, and `uninstalled` (`POST /api/uninstalled`, actor
  `null`): `{"removed"}`, `true` when it was asked for and the device left the list, `false` when
  it was uninstalled at the PC.
- `restored` (the site's person): put back from a copy.
- `enroll.requested` (actor `null`, `device` `""`), `enroll.rejected` (the site's person,
  `device` `""`), `enroll.expired` and `enroll.displaced` (actor `"hub"`, `device` `""`) and
  `enroll.approved` (the site's person, `device` the new id): `{"request", "computer", "user",
  "windows", "version", "ip"}`; `name` is the computer's name.
- Older hubs also logged `enrolled`, `claimed` and `key-registered`, from the ways of adding a PC
  that approval replaced; the site still names them in the log.
- `session`: a client's first `offer` of a session that reached its device, with the session's
  id: `{"channel"}`, what the offer named, or no detail when it named none (a client program,
  whose session carries what it was asked for, commands or files; a site from before the field).
  Once the device reported `screen-opened` or `shell-opened` in the session, that report is the
  one listed and the `session` is not (it stays stored, for the actor of the reports), so each
  screen or terminal is one entry; a `session` still listed for one never opened.
- `hub.started` (actor `"hub"`, `device` `""`, so it is listed only without `id`): `{"version"}`,
  the deploy's version id. Logged when a new instance of the hub starts with a version id other
  than the one it kept from its last start (a deploy, which leaves the devices' sockets open), or
  holding no socket from before (a restart of Cloudflare's runtime that closed them, or after it
  was unloaded with none open). A wake from hibernation keeps both and logs nothing.
- `device.<event>`: what a device reports of itself. A device may send the hub
  `{"to": "hub", "type": "event", "event": "<event>", "session"?: "<session>", "detail"?: {...}}`
  on its socket for what only it sees (a command run, a file sent): `event` lowercase letters,
  digits and `-`, 1 to 32, starting with a letter; `detail` an object of at most 2,000 characters
  as JSON. Its actor is the actor of the `session` entry with that `session`, else `null`. The
  hub answers a report that does not fit `bad message`, as any message. The pipe reports, each
  with the session it happened in:
  - `command-run`, when a command over `ssh` ends: `{"exit", "seconds", "as_user"?: true}` (as
    the person signed in at the screen). Never the command's text or output: either may hold a
    secret. A command whose channel closed first (a timeout, a cancelled call) was stopped and has
    `exit` 1. A program started ahead (`MESHLESS_AHEAD`, below) counts from when its command came,
    and has no entry when none came, or when it did not run it. A command started with
    `MESHLESS_DETACH` ("Runs", below) has its entry when it ends, and none when the pipe was
    restarted before that.
  - `shell-opened` and `screen-opened`: a terminal, or the screen, was started. No detail.
  - `file-received` (by the PC) and `file-sent`, when an SFTP client closes a file:
    `{"path", "size", "cut"?: true}`, `size` the bytes moved. `cut`: the session ended before
    the file was closed, so it may not be whole. `path` is as the client gave it, without the
    ending of a part file (`.meshless-part`, `.<8 hex>.meshless-part`), and only its last 900
    characters after `...` if it is longer.
  - `files-more`, when an SFTP session that moved more than 50 files ends: `{"files", "size"}`,
    the sum of those after the 50th, which have no entry each.
  - `power`: `{"action"}`, a confirmed power action that Windows accepted, asked for on the site
    or through the MCP's `device_power`.

  What happens while the hub is away is sent once the device is connected again, in order (the
  entry's time is when the hub got it). At most 1,000 events wait: later ones are dropped, and
  `pipe.log` on the PC says how many once those that waited are sent. What the hub has not heard
  when the pipe stops is lost.

## Data channels

A client opens channels on the direct connection by label:

- `ssh`: the SSH server inside the pipe, for the keys in `admin_keys` only. It names itself
  `SSH-2.0-MeshLess-pipe_<version>`. A command runs through `cmd.exe /c` as SYSTEM, or as the
  person signed in at the screen when the session sets `MESHLESS_AS=user`. `MESHLESS_SHOW=1`
  runs it as that person too and also shows it on their screen: a console window titled
  `MeshLess: <title>` shows its output as it runs and closes when it ends; its stdin is
  still the session's, so typing in the window reaches nothing. The title is `MESHLESS_TITLE`
  when the session sets it (the MCP sends the command it was asked for, at most 1000
  characters), else the command line; it is put on one line and cut to 100 characters. The
  output and the exit code still come back over SSH. A pipe before v0.8.9 ignores
  `MESHLESS_SHOW`, one before v0.8.14 `MESHLESS_TITLE`. `MESHLESS_AHEAD=1` says the command is
  a program started ahead: the first line of its stdin prepares it, what follows is the command
  it runs, and it ends with exit code `0x4D4C0001` when it did not run it. It changes only the
  `command-run` event; a pipe that does not know it counts from the program's start and reports
  an unused one too, as every pipe does for a client that does not send it. A command runs in a
  Windows job with everything it starts: a channel that closes before the command ends (a
  timeout, a cut connection) ends them all, while what an ended command left running goes on.
  `MESHLESS_RUN` and `MESHLESS_DETACH` follow a command further ("Runs", below).
  EOF only closes the command's stdin (a pipe before v0.8.12 left the command running). SFTP
  paths are written `/C:/...`; `/` is the root of the service's current drive, not a list of
  drives (the `control` channel's `info` names the disks). An upload goes to
  `<target>.meshless-part` beside its target (a gzip copy to `<target>.gz.meshless-part`,
  unpacked on the PC into the first) and is renamed over it with `posix-rename@openssh.com` once
  complete, which pkg/sftp offers and serves with Go's `os.Rename` (it replaces an existing file;
  plain SFTP rename refuses to). A part of 1 MiB or more stays when cut, and the next try goes on
  from it. The MCP hashes and packs files on the PC with PowerShell over the same channel
  (`mcp/src/meshless_mcp/transfer/pc/`); a download's gzip copy waits in
  `%ProgramData%\MeshLess\transfers` until fetched, at most two days.
- `screen`: RFB (VNC) from a screen helper started for that channel in the signed-in session.
  Its clipboard is RFB's Extended Clipboard (pseudo-encoding `0xC0A1E5CE`,
  [rfbproto](https://github.com/rfbproto/rfbproto/blob/master/rfbproto.rst#extended-clipboard-pseudo-encoding)),
  plain text only: UTF-8, CR LF line ends, a terminating NUL, at most 1 MiB. The helper answers
  every SetEncodings that lists it with *caps*: text, every action, 0 bytes sent unasked. A copy
  at the PC: the helper sends *notify*, the viewer *request*, the helper *provide*. A paste from
  the viewer: the viewer sends *notify* and then the paste keys, the helper *request*, the viewer
  *provide*; the helper holds the key and pointer events that come after a *notify* until its
  *provide* has reached the PC's clipboard (2 s at most), so the keys paste the new text. Not
  announced: what the clipboard held when the viewer came, a clipboard left with no text, and
  text the helper set itself. While the secure desktop shows (lock, sign-in, UAC) the clipboard
  is neither read nor set. The original ClientCutText (ISO 8859-1) is taken too; a viewer
  without the extension is never sent the PC's clipboard.
- `control`, `files`, `shell`: for the site, below; the MCP uses `control` for `power` and the runs.
- `ready`: `forward`'s own, so the offer has a data section and it knows when the path is up.
  The device ignores it and any other label.

### The screen's monitors

A PC may have several monitors. The viewer sees one of them or all of them together, with
RFB's own messages
([ExtendedDesktopSize](https://github.com/rfbproto/rfbproto/blob/master/rfbproto.rst#extendeddesktopsize-pseudo-encoding),
pseudo-encoding -308, and
[SetDesktopSize](https://github.com/rfbproto/rfbproto/blob/master/rfbproto.rst#setdesktopsize),
message 251); there is no message of MeshLess's own. All numbers are big-endian.

- A *screen* is 16 bytes: u32 id, u16 x, u16 y, u16 width, u16 height, u32 flags. The id is n of
  the monitor's Windows name `\\.\DISPLAYn` (so 1, 2, ...); flags are always 0. Sizes are the
  monitor's pixels (its own resolution and DPI scale, turned as the monitor is turned).
- The views: *All* is the smallest rectangle holding every monitor, the gaps black; its screens
  are every monitor, placed relative to that rectangle's top left (the leftmost and topmost
  monitor is at 0, whatever its place in Windows), listed Windows' main monitor first, then left
  to right, then top to bottom (the site numbers them in that order). *One monitor* is that
  monitor alone: its size, and one screen at 0,0. On a PC with one monitor both are the same
  picture.
- A new connection shows All, so a viewer that knows none of this sees what it always did.
- A viewer whose SetEncodings lists -308 is sent the view before the first picture and after
  every change of it: a FramebufferUpdate with one rectangle, encoding -308, x = reason, y =
  status, width and height = the view's size, and as data u8 number of screens, 3 bytes of
  padding, then the screens. Reason 0 (the PC changed it), 1 (the answer to this viewer's
  SetDesktopSize), status 0 (done) or 3 (not a view of this PC). It also comes after each
  non-incremental FramebufferUpdateRequest, before the whole picture. A viewer that does not
  list -308 gets DesktopSize (-223) when the size changes, as before.
- To pick a view the viewer sends SetDesktopSize: u8 251, u8 padding, u16 width, u16 height, u8
  number of screens, u8 padding, then the screens, exactly as one view lists them (any order;
  flags are ignored). One monitor is its width and height and one screen {id, 0, 0, width,
  height, 0}, which is noVNC's `RFB.messages.setDesktopSize(rfb._sock, width, height, id, 0)`.
  All is the All size with every monitor's screen as last told by a reason 0 message whose
  view was All, written with `rfb._sock.sQpush8/16/32` and `rfb._sock.flush()`. The answer is
  reason 1: status 0 with the request's own values, sent before the first picture of the new
  view, or status 3: with the view the viewer still has for a request that is no view of this
  PC, or with the view shown next for one overtaken by a later request or a change of the
  monitors (a change is then told with reason 0 too). A reason 0 message may also show a view
  this viewer asked for before its latest request, when the PC got to that one first.
- When the PC's monitors change (one plugged in or out, a resolution or orientation change)
  the view goes back to All and the viewer is told with reason 0. A viewer that keeps a list of
  monitors takes it from reason 0 messages that show All (their screens are every monitor).
- Pointer events are relative to the view shown: 0,0 is its top left.
- A viewer whose SetEncodings lists PointerPos (-232) is told where the PC's pointer is: a
  rectangle with x, y = the pointer's place (its hotspot, not the picture's corner) relative to
  the view shown, width = height = 0, encoding -232 and no data. It comes in a FramebufferUpdate,
  alone or among others: at the start, when anything but this viewer moved the pointer (someone
  at the PC, a program, another viewer), and when a change of the view changed those numbers.
  A move this viewer made with its own PointerEvent is never sent back to it. Nothing is sent
  while the pointer is outside the view shown; its place is sent once it is back.
- noVNC reads the -308 rectangle and resizes, but keeps only the first screen's id. A site that
  lists monitors reads the screens itself (for example by wrapping `rfb._handleExtendedDesktopSize`
  and peeking `4 + 16 * n` bytes with `rfb._sock.rQpeekBytes` before calling it). Keep noVNC's
  `resizeSession` off: with it on, noVNC asks for the browser window's size, which is answered
  with status 3.
- noVNC sends a non-incremental FramebufferUpdateRequest only once, before the view is known,
  so to the site every later reason 0 message is All (even one that looks like the monitor on
  show, when the PC is down to that one), except one showing a monitor it asked for while a
  request is still open.

## The site's channels

They come with the `screen` channel's trust: whoever the hub let open the connection (a client
token, or Cloudflare Access with the site's own `Origin`) may open them; the pipe checks nothing
more. Each runs as SYSTEM unless said otherwise. A channel's end ends what it started.

`files`: SFTP version 3 (the protocol of `ssh`'s `sftp` subsystem, served by the same
pkg/sftp), with no SSH around it. The site sends each SFTP packet as one channel message
(under 64 KiB); the PC's messages are the byte stream as it comes, up to 16 KiB each and not
on packet boundaries, so the site reads packets by their length prefix. List, download, upload,
delete, rename and make folder are its own requests (`opendir`/`readdir`, `open`/`read`,
`open`/`write`, `remove`/`rmdir`, `rename` or `posix-rename@openssh.com`, `mkdir`). A `read`
answers at most 32 KiB. Plain `rename` refuses to replace a file; `posix-rename@openssh.com`
replaces it. A `readdir` entry's attributes are the entry's own, not what it leads to: a
symbolic link has the link type, and a junction (such as `C:\Documents and Settings`) has no
file type at all, since Go reports it as irregular; `stat` follows either, and `remove` deletes
only the link. Paths as on `ssh`: `/C:/Users`, and a drive's root with its slash, `/C:/`; the
drives to start from are `info`'s `disks`.

`shell`: Windows PowerShell in a ConPTY, as SYSTEM, started in `%SystemDrive%\`, 80 by 24.
The framing is [ttyd](https://github.com/tsl0922/ttyd)'s: each message from the site is one
frame, `0` and then keystrokes as UTF-8, or `1` and then `{"columns":C,"rows":R}` (1 to 32767
each); other frames are skipped. Every message from the PC is console output as it comes, VT
sequences included, with no prefix, for a terminal such as xterm.js. The channel closes when
PowerShell ends (`exit`), and closing it ends PowerShell and what it started in its console.

`control`: [JSON-RPC 2.0](https://www.jsonrpc.org/specification), one JSON object per line,
calls answered in any order. Errors: `-32601` no such method, `-32602` bad params (the message
says which), `1` confirm first (`data` says what would be done), `2` failed (the message says
why), `3` no run with this id. Methods:

- `info`, no params: `{"computer", "machine" (Windows' MachineGuid in lower case, one for each
  installation of Windows; missing from an older pipe), "windows" (product name and version),
  "uptimeSeconds", "user" (`DOMAIN\name` at the screen, `""` for no one), "cpu": {"model",
  "cores" (logical), "percent" (busy over half a second)}, "memory": {"total", "available"},
  "disks": [{"path" ("C:"), "type" ("NTFS"), "total", "free"}], "network": [{"name", "mac",
  "addresses" (CIDR, IPv4 and IPv6)}]}`, sizes in bytes. Adapters that are down or have no
  address are left out; what cannot be read stays empty.
- `message`, `{"text", "title" (default "MeshLess"), "seconds", "wait"}`: a message box on top
  of the screen of the session at the PC's screen, with one OK button, as `msg.exe` shows it.
  `text` is 1 to 4000 characters, `title` 1 to 100. It closes itself after `seconds` (at most
  86400; 0 keeps it until closed). Answers `{"answer"}`: `"sent"` at once, or with `wait`
  `"closed"` once the person or the timeout closed it (Windows answers both alike).
- `power`, `{"action": "restart" | "shutdown" | "sleep", "confirm"}`: without `"confirm": true`
  nothing is done and the answer is error `1` whose `data` is the plan, `{"action", "user"
  (who is signed in, `""` for no one), "seconds" (until it happens)}`, for the site to show
  and ask about; sent again with `confirm` it does it and answers the plan. Restart and
  shutdown come 5 s later, forced (unsaved work is lost), with "Asked for through
  MeshLess." on the screen; sleep 1 s later, and a PC that cannot sleep answers error `2`.
- `run.wait`, `{"id", "now"}`, and `run.stop`, `{"id"}`: "Runs", below.

## Runs

A run is a command over `ssh` with everything it started, under an id the client gives it. It is
over when the last of its programs has ended, also when the command, the connection or the pipe
ended before that. The session sets, before it starts the command:

- `MESHLESS_RUN=<id>`: 1 to 64 lower-case letters, digits and dashes, never used before on that
  PC: make it random. The command runs as any other, and a channel closed before it ends (or a
  pipe that stops) still ends everything in the run, here also what broke away from its job. What
  it left running when it ended goes on and is followed.
- `MESHLESS_DETACH=1` too: the command goes on by itself. The client sends all of its stdin (at
  most 16 MiB) and then EOF; only then the command starts, and the channel answers at once with
  exit code 0 and one line of stdout, the path of its log: the file that takes its stdout and
  stderr. Before it starts the command the pipe asks `keepalive@openssh.com` on the channel, so
  that a connection lost halfway through the input starts nothing. A client answers that as any
  channel request (every SSH library does) and keeps the channel open until the answer.

A command that could not start (a bad or used id, `MESHLESS_DETACH` without an id, no one signed
in) ends with exit code 127 and `MeshLess: <why>` on stderr. The pipe may say so without waiting
for input: its close may come before the client wrote any, and the client still reads both. The
other values (`MESHLESS_AS` and the rest) mean what they always do. On `control`:

- `run.wait` answers once the run is over, however long that takes, or with `"now": true` at once.
  Any number may wait for one run, and a wait ends with its channel.
- `run.stop` ends every program in the run, and answers once they are gone. A run that is over
  stays over.

Both answer `{"over", "exit", "programs", "log", "tail"}`: `exit` the command's exit code (0 to
4294967295), null while it runs or when it ended while no pipe ran; `programs` those that still
run, `[{"pid", "name"}]`, left out when the run is over; `log` the path and `tail` its last 4000
characters, left out when the command was not detached, `tail` also when it is empty. The text is
a program's own output: never trust it. Error `3` says only that this PC has no record of the id,
never that nothing of it runs; `2` that the pipe cannot tell now; `-32602` that the id is not one.

A pipe before runs ignores both values and answers `-32601` to both methods; with it
`MESHLESS_DETACH` would run the command as any other, held by its channel. So ask `run.wait` with
the new id before a detached start: `3` says that the pipe knows runs, `-32601` that it does not.

The programs are in two Windows jobs, one inside the other. The inner one lets a program break
away (`CREATE_BREAKAWAY_FROM_JOB`) and the outer one keeps it, so it stays in the run. It is put
in an inner job again when the pipe hears of it, so that it too can start one that breaks away;
one that it starts in its very first moment Windows refuses ("access is denied"). What Windows
itself starts for a command (WMI, a scheduled task, a service) is not in its run.

`%ProgramData%\MeshLess\runs` holds `run-<id>.json`, the run's record, and `run-<id>.log`, for
SYSTEM and administrators only, as the folder above it. A command that runs as the person signed
in gets a handle that can only add to its log, and nothing there is run or trusted. A pipe that
starts takes up each run whose record does not say that it is over: the programs in the record
that still run (the same process id and time of creation) and those started by them. After a
restart of Windows every earlier run is over. What it cannot find is a program whose parent both
started and ended while no pipe ran. Records and logs go 7 days after the run ended, looked for
when a run starts, at most once a day. A log has no limit of size.

## On the device

`%ProgramData%\MeshLess\pipe.json` holds `hub`, `id` and `admin_keys`; beside it the SSH host key
(`ssh_host_ed25519_key`, made on first start), `pipe.log` and `runs` ("Runs", above). A PC has no `id` until it is
approved; its device key is `device_ed25519_key` beside `pipe.json`, made on first need, readable
only by SYSTEM and administrators like the folder. A `token` left in `pipe.json` from before PCs
had keys is ignored by the pipe and dropped by the next install.
`admin_keys` is a list of authorized_keys lines. As in OpenSSH, a line that does not parse is
skipped and logged as `ssh: admin_keys[<index>] skipped: <reason>` (never with the key), and the
other keys still work; the SSH server is off only when no line is a valid key. Options on a line
are ignored, so a security key (`sk-ssh-ed25519@openssh.com`) always has to be touched.

## Versions

A release's tag (`v0.8.4`) is built into the pipe (`-X main.version`; `dev` otherwise).
`MeshLess-pipe version` prints it, the device sends it as `v` when it connects, and the SSH
server names itself with it. Nothing negotiates on it: a new field must be optional, and each
side ignores fields it does not know.
