# worker: the hub

A Cloudflare Worker with one Durable Object. It introduces peers and never carries their data:
a device and a client exchange their WebRTC offer, answer and candidates through it, then talk
directly.

## Routes

- `GET /ws/device?id=<id>`: a device's WebSocket, authorised by its own device token.
- `GET /ws/client`: a client's WebSocket (the MCP, the site, `meshless-pipe forward`).
- `GET /api/devices`: the enrolled devices, each with `online`.
- `POST /api/devices {"id", "name"}`: enroll a device and get its token (shown once).
- `DELETE /api/devices?id=<id>`: remove a device; its token stops working and its connection closes.
- `GET /api/ice`: the STUN servers (and TURN, when configured) peers should use.

Everything but `/ws/device` needs the client token as `Authorization: Bearer <token>`.
A message on either socket is JSON with `to`; the hub adds `from` and passes it on,
only between a device and a client.

## Deploy

```
npm install
npx wrangler deploy
npx wrangler secret put CLIENT_TOKEN          # any long random string
npx wrangler secret put TURN_KEY_ID           # optional: Cloudflare Realtime TURN key
npx wrangler secret put TURN_KEY_TOKEN        # optional
```

For local runs put `CLIENT_TOKEN=...` in `.dev.vars` (ignored by git) and run `npx wrangler dev`.

## Why these pieces

- Durable Object with WebSocket Hibernation: one place that knows who is online, at no cost
  while sockets sit idle; `ping`/`pong` is answered without waking it.
- Several STUN servers in different networks: some home routers leave through more than one
  public IPv4 address, and each STUN server sees only one of them. Offering every address is
  what makes IPv4 hole punching work there.
- TURN is only a fallback for networks where a direct path is impossible.
