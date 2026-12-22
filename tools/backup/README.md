# backup: a copy of the hub's devices, kept outside Cloudflare

`backup.py` saves what the hub needs to let the same PCs in again without touching them: each
device's id, name, public key and state. When the hub loses its list, the site puts them back from
that file (`docs/recovery.md`).

It writes `~/.MeshLess/hub-devices-<time>.json`, a new file each time, and prints its path and the
PCs' names. The file holds no secret, but it is private, and whoever changes it chooses which keys a
restore trusts: keep it out of the repo and restore only a file of your own.

## Who may

The hub has no route that gives the copy: the tool asks Cloudflare for the Durable Object's database
with Cloudflare's own command line (`cf durable-objects export`), so it takes the Cloudflare account
(`CLOUDFLARE_API_TOKEN`, or a `cf` sign-in). The client token does not do. The database also holds the
event log and a secret of the hub's, so it lies in a folder inside `~/.MeshLess` only until the
devices are read, then is deleted.

Restoring (`POST /api/devices/restore`, `docs/protocol.md`) trusts keys, as approving a PC does, so
like that it takes a person signed in on the site; the client token gets `403`.

## Run

From `mcp/`, with Node.js installed:

```
uv run python ../tools/backup/backup.py
uv run python ../tools/backup/backup.py --timestamp 2026-01-02T03:04:05Z
```

With access to several Cloudflare accounts, set `CLOUDFLARE_ACCOUNT_ID` to the hub's first: without it
the export stops and lists them.

`--timestamp` is for a list already lost: the devices as they were then. Cloudflare keeps 30 days of
every SQLite Durable Object (point-in-time recovery), as long as the object was not deleted.

Run it after a PC is added, removed or renamed: nothing else changes the copy. A hub that lists no
devices is not saved, and no older file is changed.

## Test

`test_backup.py` runs with the MCP's tests (`uv run pytest` from `mcp/`).
