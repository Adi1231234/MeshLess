# worker: the hub

A Cloudflare Worker with one Durable Object. It introduces peers and never carries their data:
a device and a client exchange their WebRTC offer, answer and candidates through it, then talk
directly.

## Routes and messages

The routes, the signaling messages, the errors and the close codes are specified in
`docs/protocol.md`; the hub's side of the messages is `src/signal/protocol.ts`.

## The site's live list and the event log

The site's open pages keep a socket to the hub (`GET /ws/watch`, `src/watch/`): the hub sends the
whole list on open and after every change, and each new log entry, so a page never asks again.
The event log (`src/events/`) is a table in the Durable Object's SQLite, kept 90 days: devices
connecting and disconnecting (`src/presence.ts`), each route that changed a device
(`events/changes.ts`), each session a client opened and what a device reports of itself
(`events/sessions.ts`, `src/signal/device-event.ts`). Who did it comes from the Worker in a
header only it sets (`src/actor.ts`). The types and fields are in `docs/protocol.md`.

## Deploy

```
npm install
npx wrangler deploy
npx wrangler secret put CLIENT_TOKEN          # any long random string
npx wrangler secret put TURN_KEY_ID           # optional: Cloudflare Realtime TURN key
npx wrangler secret put TURN_KEY_TOKEN        # optional
npx wrangler secret put TURN_ACCOUNT_ID       # with TURN: the account id, to read its TURN use
npx wrangler secret put TURN_USAGE_TOKEN      # with TURN: an API token with Account Analytics Read
npx wrangler secret put DEVICE_HUB            # for "add a PC": https://meshless-hub.<you>.workers.dev
npx wrangler secret put ADMIN_KEY             # for "add a PC": the operators' SSH public keys, one per line
```

`wrangler secret put` reads one line when typed into; for several keys pipe a file in
(`npx wrangler secret put ADMIN_KEY < keys.pub`), which it reads whole.

For local runs put `CLIENT_TOKEN=...` in `.dev.vars` (ignored by git) and run `npx wrangler dev`.

## Test

`npm test`: the tests in `test/` run inside the Workers runtime (Miniflare), Durable Object and
SQLite included, with Cloudflare's [Vitest plugin](https://developers.cloudflare.com/workers/testing/vitest-integration/)
(`vitest.config.ts`). CI runs them with `tsc` and a dry-run bundle.

## The site's address and sign-in

The web page is served only on an address of its own, behind Cloudflare Access; PCs and
programs keep using the Worker's `workers.dev` address with their tokens.

1. Add a domain to the Cloudflare account, and deploy with it (on every deploy):
   `npx wrangler deploy --domain hub.example.com`. `workers_dev: true` in `wrangler.jsonc`
   keeps the `workers.dev` address on beside it; without it wrangler turns that address off.
2. Zero Trust: add Google as a login method, and a self-hosted Access application for that
   address with a policy that allows your email addresses.
3. Tell the Worker (kept out of this public repo):
   `npx wrangler secret put SITE_HOST` (hub.example.com),
   `npx wrangler secret put ACCESS_TEAM` (https://<team>.cloudflareaccess.com),
   `npx wrangler secret put ACCESS_AUD` (the application's audience tag).

The Worker checks Access's token itself (`src/access.ts`, with
[jose](https://github.com/panva/jose)), so a request that did not come through Access is refused. Set the
application's cookie to `SameSite=Lax` (Access's default is `None`, sent with requests that any
web site's page makes). Lax still lets pages of other addresses on the same domain send it, so a
request that changes something or opens a socket must also name the site as its `Origin`
(`src/site/same-origin.ts`). `Strict` is not used: Cloudflare warns it can loop the sign-in, and a
link from elsewhere would open the site signed out.

The site's files are served by `src/site/files.ts`: `index.html` is fetched again on every visit,
and the Worker writes this deploy's version id (the `VERSION` binding, `version_metadata`) into
the address of every file it names, `/v/<version>/style.css`. Those are cached by the browser for
a year (`immutable`); everything the page loads after them (its imports, its texts, its fonts) is
named relative to them, so a page opened again asks for nothing but `index.html` and the PC list,
and a deploy starts every browser on its own files. A file asked for under an older version is
the current one, not cached.

## Adding a PC from the site

`POST /api/installer` enrolls the PC under a free id and answers with `MeshLess-<id>.ps1`: the
values (`DEVICE_HUB`, the id, a one-time code, each line of `ADMIN_KEY` as its own key), the install scripts of `install/` as
they were when this Worker was deployed (bundled as text, `rules` in `wrangler.jsonc`), and
`install/from-site.ps1`, which trades the code for the PC's token (`POST /api/devices/claim`,
`src/claim/`) and runs them. The file never holds the token: Windows PowerShell logs a script it
deems suspicious, whole, as event 4104 in `Microsoft-Windows-PowerShell/Operational`, on by
default and readable by everyone signed in at the PC, and the installer is logged so. So the code
buys the token once: a user who reads it from the log later gets nothing, and an install that
failed after the trade cannot be finished by someone else. It also stops after a day. The
installer keeps the token in `pipe.json` before anything else, so running the file again after a
failure installs with that one. A PC whose code was used and that kept no token (or whose code
someone else used first, in the moments before the person answers the administrator prompt; the
installer reports it) needs a new file: delete the PC on the site and add it again. Without `DEVICE_HUB` and `ADMIN_KEY` it answers `503`
and enrolls nothing. The file starts with a UTF-8 byte order mark: Windows PowerShell 5.1 reads a
file without one in the system's ANSI code page.

## Why these pieces

- Durable Object with WebSocket Hibernation: one place that knows who is online, at no cost
  while sockets sit idle; `ping`/`pong` is answered without waking it.
- Several STUN servers in different networks (`src/ice/servers.ts`): some home routers leave
  through more than one public IPv4 address, and each STUN server sees only one of them
  (`docs/findings.md`).
- TURN is offered when `TURN_KEY_*` are set (on since 2026-12-18), as a fallback: connections stay
  direct when they can (`docs/findings.md`). The hub hands it out only while 30 days of its use
  are under 800 GB of the free 1,000 GB a month, since Cloudflare has no spending cap for it
  (`src/ice/budget.ts`, `docs/protocol.md`).
