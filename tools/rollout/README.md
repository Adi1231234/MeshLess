# rollout: update PCs that already run MeshLess

`rollout.py` updates PCs through MeshLess itself, with the MCP's own client code
(`meshless_mcp.run`), so it needs nothing on the PC beyond MeshLess.

On each PC, at once:

1. It writes `update.ps1` there and starts it in a process of its own: installing restarts the
   service that ran the command. `update.ps1` downloads this repo at `--ref` from GitHub and runs
   its `install/install.ps1 -Version <tag>`, which keeps the PC's own settings.
2. It waits for that process to end (a call that blocks on it) and reports with `status.ps1`,
   which reuses `install/pipe.ps1`'s paths and names: the pipe's version and SHA-256, checked
   against the release's (GitHub's asset digest), the service's state, and how the update ended.

The service's restart cuts the call that waits, so it is made again every 5 s, for 10 minutes in
all. That retry is polling, kept on purpose: the hub offers a client no signal that a device is
back (a message to an offline device is answered `unreachable` at once, and `GET /api/devices`
is a snapshot), so there is nothing to wait on. A hub event for that would let this wait instead.

`--dry-run` only reports and changes nothing. The exit code is 1 unless every PC runs the release
and no update failed.

## Run

From `mcp/`, with the MCP's environment (`MESHLESS_HUB` and the rest, see `mcp/README.md`):

```
uv run python ../tools/rollout/rollout.py --dry-run pc-1 pc-2
uv run python ../tools/rollout/rollout.py pc-1 pc-2
```

`--version` (default the latest release) is the pipe to install, the same tag on every PC.
`--ref` (default `main`) is the branch, tag or commit whose `install/` runs; it must have
`install.ps1 -Version` (after v0.8.3). Try install changes on one PC from their branch before
merging them: `--ref my-branch pc-1`.
