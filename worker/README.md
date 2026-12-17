# worker: the hub

A Cloudflare Worker with one Durable Object. It introduces peers and never carries their data:
a device and a client exchange their WebRTC offer, answer and candidates through it, then talk
directly.

## Routes

- `GET /ws/device?id=<id>&v=<version>`: a device's WebSocket, authorised by its own device token.
  `v` is the MeshLess version it runs (the pipe sends it from v0.8.4); the hub keeps it.
- `GET /ws/client`: a client's WebSocket (the site, `MeshLess-pipe forward`).
- `GET /api/devices`: the enrolled devices, each with `online`, `state` (`null`, `"removing"` or
  `"uninstalled"`), `stateAt` (when that state began, ISO time, or `null`), `connectedAt` (when
  it last connected, or `null` when it has not connected since it was enrolled) and `version`
  (what it said it runs when it last connected, or `null`).
- `POST /api/devices {"id", "name"}`: enroll a device and get its token (shown once). For an id
  that exists, the old token stops working and a connection made with it closes. Without an
  `id` the hub makes a free one from the name (`Front desk` is `front-desk`, then `front-desk-2`;
  a name with no Latin letter gets `pc`, `pc-2`, ...).
- `PATCH /api/devices?id=<id> {"name"}`: rename it. The name is trimmed, 1-64 characters, no
  control characters; `400` otherwise, `404` for an unknown id.
- `DELETE /api/devices?id=<id>`: delete a device from the list (the site's "delete from the
  list"); its token stops working and its connection closes. Nothing is uninstalled.
- `POST /api/devices/uninstall?id=<id>`: uninstall MeshLess from the PC (the site's "remove").
  Connected: the hub tells
  it at once; offline: the device is marked `"removing"` and told the moment it next connects.
  `DELETE` on the same path cancels while it is still pending (`409` when nothing is).
- `POST /api/installer {"name"}`: add a PC and get its one-file installer (below).
- `POST /api/uninstalled?id=<id>`, with the device's own token, on the Worker's address only:
  the PC says MeshLess is leaving it (`uninstall.ps1` calls it first). Asked for by the site, the
  record goes; done at the PC itself, the record stays as `"uninstalled"` with the time, and its
  token is revoked, so the site shows it until someone deletes it from the list.
- `GET /api/ice`: the STUN servers (and TURN, when configured) peers should use.

On the Worker's own address everything but `/ws/device` and `/api/uninstalled` needs the client
token as `Authorization: Bearer <token>`; on the site's address, Access sign-in (below).
The hub's own messages to a device carry `"from": "hub"`; a client's always carry its own id, so a
device acts on `uninstall` only from the hub.
A message on either socket is a JSON object with `to` and `type` (`offer`, `answer`, `candidate`
or `error`), and optionally `session`, `sdp`, `candidate`, `ice` and `error`
(`src/signal/protocol.ts`). The hub passes only those fields on, adds `from`, and only between a
device and a client. It answers a message it cannot pass on with `{"type": "error", "error"}`:
`not JSON`, `bad message` (a missing or wrongly typed field) or `unreachable`. It closes a
device's socket with `4000` when the same device connects again, and `4001` when the device is
deleted from the list, uninstalled or enrolled again.

## Deploy

```
npm install
npx wrangler deploy
npx wrangler secret put CLIENT_TOKEN          # any long random string
npx wrangler secret put TURN_KEY_ID           # optional: Cloudflare Realtime TURN key
npx wrangler secret put TURN_KEY_TOKEN        # optional
npx wrangler secret put DEVICE_HUB            # for "add a PC": https://meshless-hub.<you>.workers.dev
npx wrangler secret put ADMIN_KEY             # for "add a PC": the operator's SSH public key, one line
```

For local runs put `CLIENT_TOKEN=...` in `.dev.vars` (ignored by git) and run `npx wrangler dev`.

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
[jose](https://github.com/panva/jose)), so a request that did not come through Access is refused.

## Adding a PC from the site

`POST /api/installer` enrolls the PC under a free id and answers with `MeshLess-<id>.ps1`: the
values (`DEVICE_HUB`, the id, its token, `ADMIN_KEY`), the install scripts of `install/` as they
were when this Worker was deployed (bundled as text, `rules` in `wrangler.jsonc`), and
`install/from-site.ps1`, which runs them. Without `DEVICE_HUB` and `ADMIN_KEY` it answers `503`
and enrolls nothing. The file starts with a UTF-8 byte order mark: Windows PowerShell 5.1 reads a
file without one in the system's ANSI code page.

## Why these pieces

- Durable Object with WebSocket Hibernation: one place that knows who is online, at no cost
  while sockets sit idle; `ping`/`pong` is answered without waking it.
- Several STUN servers in different networks: some home routers leave through more than one
  public IPv4 address, and each STUN server sees only one of them. Offering every address is
  what makes IPv4 hole punching work there.
- TURN is only a fallback for networks where a direct path is impossible.
