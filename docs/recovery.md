# Recovery

What to do when something is lost. Each step was checked against the code. **(rehearsed)**: done on
2026-12-24 on a local hub (`wrangler dev`) and a local test PC, with the real site, MCP and pipe;
**(not rehearsed)**: nobody has done it yet. No step was tried on the live hub.

Commands with `wrangler` run in `worker/`, signed in to Cloudflare; with access to several accounts,
set `CLOUDFLARE_ACCOUNT_ID` to the hub's first, for them and for the backup tool. Everything at
Cloudflare can also be done in its dashboard from any computer.

## The laptop is lost or stolen

What is on it, if someone gets past the Windows sign-in:

- `~/.MeshLess/client-token`. **Alone it gives everything on every PC**: the screen, the files and
  a PowerShell as SYSTEM. The SSH key is needed only for SSH.
- `~/.MeshLess/id_ed25519`: the SSH key. Of no use without a way in through the hub.
- `CLOUDFLARE_API_TOKEN`, or wrangler's own sign-in: can replace the hub's code and secrets.
- A browser signed in to Google (so to the site, which can also approve a PC), Cloudflare and GitHub.
- `~/.MeshLess/hub-devices-*.json`: names and public keys, no secret.

Do this from another computer, in this order **(not rehearsed, but for what is marked)**:

1. Google account: sign the laptop out, change the password. It opens the site and maybe Cloudflare.
2. Cloudflare dashboard: change the password and end the other sessions; delete the API token
   (My Profile, API Tokens). First, because whoever holds it can undo step 3.
3. The hub's client token: Workers, `meshless-hub`, Settings, Variables and Secrets, put a new long
   random `CLIENT_TOKEN` (or `npx wrangler secret put CLIENT_TOKEN`). With the old one nobody
   gets in any more; the PCs and the site need nothing **(rehearsed)**. Then look at the site's log
   for a new "The server started" with a **new** version, up to 5 minutes later: there the hub also
   ends every connection to itself that the old token opened. Until then these go on, and a new one
   with the new token may be refused. Connections to the PCs stay: step 6.
4. Zero Trust: revoke your user's sessions, so the laptop's site cookie stops working.
5. GitHub: end the laptop's session, its tokens and keys. New PCs install what this repo releases.
6. Cut what is already open, after the new "The server started" of step 3. A connection to a PC
   goes on without the hub, so no new token ends it: restart each PC, from the site or by someone
   there, to cut it now; replacing the SSH key, below, restarts MeshLess there, which cuts it too.
   A connection to the **hub** opened with the laptop's site sign-in also outlives step 4, because the
   sign-in is checked only when it opens, and it can start new ones to every PC. A new secret or a
   deploy does not close it. It is gone once the log has a "The server started" with the **same**
   version as the one before it: then cut the connections to the PCs once more, in either way.
7. On the site, look at the log for what was done (`mcp` is the client token), at the list for PCs
   you do not know and at requests to join. Remove or reject them. A PC on which something was run
   may hold more than the log shows.
8. If the laptop itself is on the list, take it off.

Then change the SSH key:

1. On the new computer: `ssh-keygen -t ed25519 -f ~/.MeshLess/id_ed25519`, put the new client token
   in `~/.MeshLess/client-token`, and set up the client pipe (`mcp/README.md`).
2. For PCs added from now on, put the whole line of `~/.MeshLess/id_ed25519.pub` in the secret
   `ADMIN_KEY`, as in step 3 above. It replaces all the keys there: with several, put one in each
   line, without the lost one. Installers then carry only these **(rehearsed)**.
3. On the PCs that are already there: `tools/keys/` (its README). `--dry-run --all` lists each PC's
   keys; name the lost one with `--remove`, in a dry run first. It puts the new key in, signs in with
   it, and only then removes the lost one, one PC at a time; any other key stays.
   Restarting MeshLess on each PC also cuts what is still open there. Run it again for the PCs that
   were offline. Running the installer again is not enough: it never removes a key. (Rehearsed in CI
   against a local hub, not on the real PCs.)

Backup hardware key: planned, none yet.

## The hub's list is lost

The PCs are fine and keep asking. They need only be on the list again, with the same id and key.

1. Do not remove, reinstall or approve anything yet.
2. Get a copy: the newest `~/.MeshLess/hub-devices-*.json`. Or, up to 30 days back and while the
   hub itself was not deleted, one from just before the loss (`tools/backup/README.md`):
   `uv run python ../tools/backup/backup.py --timestamp 2026-01-02T03:04:05Z` **(not rehearsed)**.
3. If the Worker itself is gone: deploy it again in the same Cloudflare account, under the same
   name, with all its secrets (`worker/README.md`). The PCs know only that one address. At
   Cloudflare **(not rehearsed)**. An empty hub with the same secrets, then steps 4 to 6
   **(rehearsed)**: until the secrets are in it refuses everyone, and the PC came back as itself.
4. Open the site with `#restore` at the end of its address, "Restore from a copy", choose the file,
   read the names, confirm. It adds what is missing and changes nothing that is there, also when
   done twice **(rehearsed)**.
5. **Remove again any PC you removed after the copy was made**: the copy makes it trusted again.
   One whose removal was still waiting comes back as an ordinary PC; ask for it again.
6. Wait. A refused PC asks once an hour, so all are back within about an hour. A restarted PC asks
   at once **(rehearsed: the restart)**.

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
3. Otherwise let it join anew. At the PC, in PowerShell as administrator (the edit, the request and
   the approval **(rehearsed)**; at a store PC, with its service, **(not rehearsed)**):

   ```
   $f = "$env:ProgramData\MeshLess\pipe.json"
   $c = Get-Content $f -Raw -Encoding UTF8 | ConvertFrom-Json
   $c.PSObject.Properties.Remove('id')
   [IO.File]::WriteAllText($f, ($c | ConvertTo-Json -Depth 10))
   Restart-Service MeshLess-pipe
   ```

4. Its request shows on the site. Approve it only if it is the PC you are at. If its old entry is
   still on the list, it gets a new id beside it: remove the old one.

"the hub took a newer connection with this device id" in the log is something else: two PCs have the
same id, usually because one is a copy of the other's disk. On the copy, delete
`%ProgramData%\MeshLess\device_ed25519_key` too in step 3, before the restart.
