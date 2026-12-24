# keys: make this computer's SSH key the only one the PCs let in

For a lost or stolen laptop (`docs/recovery.md`), or any key that must go. On each PC it removes
every other key and cuts every connection that is open.

**First** replace the hub's `CLIENT_TOKEN`, make the new SSH key here, and put both where the MCP
reads them (`docs/recovery.md`). The tool cannot tell whether the token was replaced: with the old
one still valid, whoever has it connects again.

From `mcp/`, with the MCP's environment (`mcp/README.md`):

```
uv run python ../tools/keys/replace_key.py --dry-run --all
uv run python ../tools/keys/replace_key.py --all
```

`--all` is every PC on the hub's list; or give ids. It begins with the key it will keep.
`--dry-run` tries the sign-in and the terminal on every PC, names the keys that would go, and
changes nothing. The exit code is 1 unless every PC is done.

One PC at a time (`meshless_mcp/in_turn.py`), up to the first that fails; the last lines name the
PCs not done and those that were offline. Run it again for them. A PC already done keeps its key
and only has its service restarted once more.

On each PC:

1. It signs in over SSH with the key. Where that fails, it adds the key beside the old ones and
   signs in again. Still refused: it stops there, and the old keys stay.
2. Only after a sign-in it makes the key the only one, and signs in once more to read the PC's keys
   and see that the service running now started after they were written.

`terminal.py` changes the keys through the PC's terminal, which needs only the client token, so a
computer whose key no PC knows yet can do it. `set-keys.ps1` runs there in a process of its own,
because it restarts the service: the service reads its keys only at its start, and its stop is what
cuts the open connections, the terminal among them.

A power cut in the instant `pipe.json` is written can damage it, as in an install: run the installer
again at that PC.

## Test

`uv run pytest ../tools/keys` from `mcp/`, against PCs that are not real. `test_set_keys_windows.py`
runs `set-keys.ps1` in Windows PowerShell with a stand-in for the service.
