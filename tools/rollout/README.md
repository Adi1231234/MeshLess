# rollout: update PCs that already run MeshLess

`rollout.py` updates PCs through MeshLess itself, with the MCP's own client code
(`meshless_mcp.run`), so it needs nothing on the PC beyond MeshLess.

On each PC, at once:

1. It writes `update.ps1` there and starts it in a process of its own: installing restarts the
   service that ran the command. `update.ps1` downloads this repo at `--ref` from GitHub and runs
   `install/install.ps1` with the PC's own settings (its `pipe.json`); the installer takes the
   latest release of the pipe.
2. It waits for that process to end and reports with `status.ps1`: the pipe's SHA-256 against
   the latest release's (GitHub's asset digest), the service's state, and the installer's last
   line. The service's restart cuts that call, and the hub tells no client when a PC is back, so
   a cut call is made again every 5 s, for 10 minutes at most.

`--dry-run` only reports and changes nothing. The exit code is 1 unless every PC runs the latest
release and no update failed.

## Run

From `mcp/`, with the MCP's environment (`MESHLESS_HUB` and the rest, see `mcp/README.md`):

```
uv run python ../tools/rollout/rollout.py --dry-run pc-1 pc-2
uv run python ../tools/rollout/rollout.py --ref v0.8.2 pc-1 pc-2
```

`--ref` (default `main`) is any branch, tag or commit: try install changes on one PC from their
branch before merging them. `--repo owner/name` points at a fork.
