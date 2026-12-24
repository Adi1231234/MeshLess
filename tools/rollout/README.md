# rollout: update PCs that already run MeshLess

`rollout.py` updates PCs through MeshLess itself, with the MCP's own client code
(`meshless_mcp.run`), so it needs nothing on the PC beyond MeshLess.

It has each PC to itself while it updates it (`mcp/docs/turns.md`). When it says nothing for long,
it may be waiting for others there: `uv run python -m pc_lock` says for whom.

One PC at a time (`meshless_mcp/in_turn.py`), up to the first that does not end well: what is wrong
there would likely be wrong on the next one too. The last lines name the PCs not done, and those
that were offline when it started. Run it again for them: a PC that is done is left alone.

On each PC:

1. It reports the PC first (`status.ps1`, below). A PC that already runs the release (its
   SHA-256 is the one GitHub published) with its service running is left alone and reported
   `"skipped": "already at <tag>"`: reinstalling would only restart its service and cut what
   runs through it. `--force` reinstalls it anyway.
2. It writes `update.ps1` there and starts it in a process of its own: installing restarts the
   service that ran the command. `update.ps1` downloads this repo at `--ref` from GitHub and runs
   its `install/install.ps1 -Version <tag> -Sha256 <its digest>`, which keeps the PC's own
   settings. Only `rollout.py` asks GitHub's API about the release, once for all PCs; the install
   scripts of v0.8.20 and before take no `-Sha256`, so with such a `--ref` each PC asks too. It
   takes over 4 minutes: the installer waits until the new pipe has proven itself, and an update that
   was undone is reported as failed (`install/README.md`, "An update that does not work").
   Its files live in `%ProgramData%\MeshLess`, which only SYSTEM and administrators can write,
   not in SYSTEM's temporary folder, where any user can plant a file SYSTEM then runs.
3. It waits for that process to end (a call that blocks on it) and reports with `status.ps1`,
   which reuses `install/pipe.ps1`'s paths and names: the pipe's version and SHA-256, checked
   against the release's (GitHub's asset digest), the service's state, and how the update ended.

The service's restart cuts the call that waits. The call is then made again once the PC has
connected to the hub anew: `GET /api/devices/connected` (`docs/protocol.md`), with the
`connectedAt` the hub listed before the update, is held open by the hub and answered the moment
the PC connects, so nothing asks again and again. 10 minutes bound the whole wait.

A PC whose pipe is older than v0.8.12 may be reported `"update": null` though the update worked:
such a pipe leaves a cut command running (`docs/protocol.md`), and the stranded wait, ending with
the update, reads and removes its result first. Its `version` and `sha256` are still true.

`--dry-run` only reports, on every PC, and changes nothing. The exit code is 1 unless every PC
runs the release, no update failed and new PCs get it too (below). When GitHub published no SHA-256 for the release, no PC
counts as running it (`at_release` is false), and the installer refuses to install it.
`github.py` finds the release as `install/release.ps1` does.

## After a release, deploy the hub too

The installer the site hands out names the release that was the latest when the hub was deployed
(`worker/README.md`, "Deploy"). After the last PC, `hub_release.py` asks the hub for that installer.
When it names another release than the latest, the last line says to deploy the hub and the exit
code is 1. `--dry-run` checks it too; with `--version` it is not checked.

## Run

From `mcp/`, with the MCP's environment (`MESHLESS_HUB` and the rest, see `mcp/README.md`):

```
uv run python ../tools/rollout/rollout.py --dry-run --all
uv run python ../tools/rollout/rollout.py --all
```

`--all` is every PC on the hub's list, so none is forgotten; or give ids: `pc-1 pc-2`.
`--version` (default the latest release) is the pipe to install, the same tag on every PC.
`--ref` (default the tag of that release) is the branch, tag or commit whose `install/` runs. The
default is the same on every PC, also when `main` changes meanwhile. It must have `install.ps1
-Version`, added after v0.8.4: an older tag fails at once with "A parameter cannot be found that
matches parameter name 'Version'" and changes nothing, so a release that old needs a newer `--ref`.
Try install changes on one PC from their branch before merging them: `--ref my-branch pc-1`.

## Test

`test_rollout.py`, `test_current.py`, `test_hub_release.py` and `mcp/tests/test_in_turn.py` run with
the MCP's tests (`uv run pytest` from `mcp/`).
