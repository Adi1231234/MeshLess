# keys: put this computer's SSH key in place of a lost one

For a lost or stolen laptop (`docs/recovery.md`), or any key that must go. On each PC it adds this
computer's key where it is missing, removes the one key you name, and cuts every connection that is
open. Every other key, such as a hardware backup key, stays.

**First** replace the hub's `CLIENT_TOKEN`, make the new SSH key here, and put both where the MCP
reads them (`docs/recovery.md`). The tool cannot tell whether the token was replaced: with the old
one still valid, whoever has it connects again.

From `mcp/`, with the MCP's environment (`mcp/README.md`):

```
uv run python ../tools/keys/replace_key.py --dry-run --all
uv run python ../tools/keys/replace_key.py --dry-run --all --remove SHA256:...
uv run python ../tools/keys/replace_key.py --all --remove SHA256:...
```

`--all` is every PC on the hub's list; or give ids. `--remove` takes a fingerprint or a `.pub` file.
The first line needs neither: it lists every key on every PC by fingerprint, type and comment, so
that you can find the lost one.

`--dry-run` changes nothing. It says of each key whether it goes, stays or is added, also on a PC
that does not let this computer's key in yet, and tries the sign-in and the terminal. A PC whose keys
could not be read is named as not done. The exit code is 1 unless every PC is done.

One PC at a time (`meshless_mcp/in_turn.py`), up to the first that fails; the last lines name the
PCs not done and those that were offline. Run it again for them. A PC already done keeps its keys
and only has its service restarted once more. It has each PC to itself meanwhile
(`mcp/docs/turns.md`); when it says nothing for long, `uv run python -m pc_lock` says whom it waits for.

On each PC:

1. It reads the keys in `pipe.json` (`pc_keys.py`) and signs in over SSH with this computer's key.
   Where that fails, it adds the key beside the others and signs in again. Still refused: it stops
   there, and nothing was removed.
2. Only after a sign-in it removes the named key, signs in once more, and checks that the list is
   the old one without that key and that the service running now started after it was written.

Only the sign-in needs a key the PC knows. The rest goes over the hub with the client token alone,
so a computer whose key no PC knows yet can do it: the list over the `files` channel, the change
through the PC's terminal (`terminal.py`). `set-keys.ps1` runs there in a process of its own,
because it restarts the service: the service reads its keys only at its start, and its stop is what
cuts the open connections, the terminal among them.

A power cut in the instant `pipe.json` is written can damage it, as in an install: run the installer
again at that PC.

## Test

`uv run pytest ../tools/keys` from `mcp/`, against PCs that are not real. `test_set_keys_windows.py`
runs `set-keys.ps1` in Windows PowerShell with a stand-in for the service.
