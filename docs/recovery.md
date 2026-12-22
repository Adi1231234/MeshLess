# Recovery

What to do when something is lost. Each step was checked against the code; **(not rehearsed)**
marks what nobody has done for real yet. Commands with `wrangler` run in `worker/`, signed in to
Cloudflare; with access to several accounts, set `CLOUDFLARE_ACCOUNT_ID` to the hub's first, for them
and for the backup tool. Everything at Cloudflare can also be done in its dashboard from any computer.

## The laptop is lost or stolen

What is on it, if someone gets past the Windows sign-in:

- `~/.MeshLess/client-token`. **Alone it gives everything on every PC**: the screen, the files and
  a PowerShell as SYSTEM. The SSH key is needed only for SSH.
- `~/.MeshLess/id_ed25519`: the SSH key. Of no use without a way in through the hub.
- `CLOUDFLARE_API_TOKEN`, or wrangler's own sign-in: can replace the hub's code and secrets.
- A browser signed in to Google (so to the site, which can also approve a PC), Cloudflare and GitHub.
- `~/.MeshLess/hub-devices-*.json`: names and public keys, no secret.

Do this from another computer, in this order **(not rehearsed)**:

1. Google account: sign the laptop out, change the password. It opens the site and maybe Cloudflare.
2. Cloudflare dashboard: change the password and end the other sessions; delete the API token
   (My Profile, API Tokens). First, because whoever holds it can undo step 3.
3. The hub's client token: Workers, `meshless-hub`, Settings, Variables and Secrets, put a new long
   random `CLIENT_TOKEN` (or `npx wrangler secret put CLIENT_TOKEN`). The old one stops at once.
4. Zero Trust: revoke your user's sessions, so the laptop's site cookie stops working.
5. GitHub: end the laptop's session, its tokens and keys. New PCs install what this repo releases.
6. A connection that is already open to a PC goes on without the hub. Restart each PC, from the
   site or by someone there, to cut it.
7. On the site, look at the log for what was done (`mcp` is the client token), at the list for PCs
   you do not know and at requests to join. Remove or reject them. A PC on which something was run
   may hold more than the log shows.
8. If the laptop itself is on the list, take it off.

Then change the SSH key:

1. On the new computer: `ssh-keygen -t ed25519 -f ~/.MeshLess/id_ed25519`, put the new client token
   in `~/.MeshLess/client-token`, and set up the client pipe (`mcp/README.md`).
2. For PCs added from now on: `npx wrangler secret put ADMIN_KEY < id_ed25519.pub`.
3. On each PC that is already there **(not rehearsed)**, in its terminal on the site. Running the
   installer again is not enough: it adds keys and never removes one.

   ```
   $f = "$env:ProgramData\MeshLess\pipe.json"
   $c = Get-Content $f -Raw -Encoding UTF8 | ConvertFrom-Json
   $c.admin_keys = @('ssh-ed25519 AAAA... the whole new .pub line')
   [IO.File]::WriteAllText($f, ($c | ConvertTo-Json -Depth 10))
   Get-Content $f
   ```

   Read what it prints. The key counts once the service `MeshLess-pipe` starts again: restart the
   PC. Do not type `Restart-Service` in this terminal: it runs inside that service and ends with it,
   perhaps before the start. Do one PC, see that it is back, then the next.

Backup hardware key: planned, none yet.

## The hub's list is lost

The PCs are fine and keep asking. They need only be on the list again, with the same id and key.

1. Do not remove, reinstall or approve anything yet.
2. Get a copy: the newest `~/.MeshLess/hub-devices-*.json`. Or, up to 30 days back and while the
   hub itself was not deleted, one from just before the loss (`tools/backup/README.md`):
   `uv run python ../tools/backup/backup.py --timestamp 2026-01-02T03:04:05Z` **(not rehearsed)**.
3. If the Worker itself is gone: deploy it again in the same Cloudflare account, under the same
   name, with all its secrets (`worker/README.md`). The PCs know only that one address
   **(not rehearsed)**.
4. Open the site with `#restore` at the end of its address, "Restore from a copy", choose the file,
   read the names, confirm. It adds what is missing and changes nothing that is there
   **(tested by the hub's tests and on a local hub, not on the live one)**.
5. **Remove again any PC you removed after the copy was made**: the copy makes it trusted again.
   One whose removal was still waiting comes back as an ordinary PC; ask for it again.
6. Wait. A refused PC asks once an hour, so all are back within about an hour. A restarted PC asks
   at once.

The log is not in the copy. With no copy at all, see "The hub refuses a PC", for each PC.

## Cloudflare cannot be reached

- A connection that is already open to a PC goes on. No new one can be made: not from the site, not
  by the MCP. There is no second hub and no way around it; someone has to be at the PC, or another
  remote tool must be on it.
- Nothing to do on the PCs: they keep trying, at least once a minute, and come back by themselves.
- If the Cloudflare account is lost for good, so is the hub's address. A new hub has a new one, and
  each PC needs the new hub's installer run on it, by someone there **(not rehearsed)**.

## The hub refuses a PC

It shows as not connected or is not on the list, though it is on and has internet. On the PC,
`%ProgramData%\MeshLess\pipe.log` says "the hub no longer admits this device". Its id is not on the
list, it is there as uninstalled, or it has another key there.

1. Was it removed on purpose? Then stop here.
2. Several PCs at once, or missing from the list: "The hub's list is lost", above.
3. Otherwise let it join anew **(not rehearsed)**. At the PC, in PowerShell as administrator:

   ```
   $f = "$env:ProgramData\MeshLess\pipe.json"
   $c = Get-Content $f -Raw -Encoding UTF8 | ConvertFrom-Json
   $c.PSObject.Properties.Remove('id')
   [IO.File]::WriteAllText($f, ($c | ConvertTo-Json -Depth 10))
   Restart-Service MeshLess-pipe
   ```

4. Its request shows on the site. Approve it only if it is the PC you are at.

"the hub took a newer connection with this device id" in the log is something else: two PCs have the
same id, usually because one is a copy of the other's disk. On the copy, delete
`%ProgramData%\MeshLess\device_ed25519_key` too in step 3, before the restart.
