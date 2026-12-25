# Whose turn it is on a PC

Many agents and scripts use the same PCs. A call that touches one takes its turn there, through
[pc_lock](../../pclock/README.md), the package the MCP server for MeshCentral can use too: both
then share one line per PC. How it works inside, and how to look at the line or free a PC by hand
(`python -m pc_lock`), is described there. Here is what MeshLess does with it.

## On the tools

- `lock`, on `run_command`, `run_command_as_user`, `upload_file`, `download_file` and
  `device_power` (which refuses `"shared"`): `"shared"`, `"alone"`, or the id of a hold or a run.
  It is required. The tool list says so, but a chat that opened before `lock` existed keeps its old
  list: its call without `lock` runs nothing and is told what to add, so it can go on.
- `list_devices`, `device_info`, `probe_devices` and `device_toast` take none and never wait.
  `list_devices` shows in `in_use` who uses a PC, for what, and how many wait.
- `timeout_seconds` counts from the turn, not from the call. A PC that is offline fails at once,
  without a wait for its turn.
- A reply has `beside` (what others did on the PC meanwhile) and `running` (what still runs there
  and how to wait for it or stop it, or null).
- `background` starts a command and returns. It runs without a connection, its output goes to a log
  on the PC, and `wait_run` and `stop_run` take its id. A PC with a pipe from before runs refuses it
  before anything starts.
- `hold` keeps PCs for a series of calls, `release` ends a hold or lets a run be.

## When a command is over

A command holds its PC until the PC says that it ended, with every program it started
([docs/protocol.md](../../docs/protocol.md), "Runs"). `runs.py` asks after each command, over a
connection to the PC's `control` channel that `control.py` keeps open (on a first call it is made
at the same time as the SSH one):

- Nothing is left: the turn ends.
- Something is left (`Start-Process`), or the PC does not say within 10 s: the call returns, and the
  rest counts as a run, which keeps the PC until the PC says it is over.
- The connection was cut, the call was cancelled, or the server was killed: the same.

`following.py` asks the PCs about those runs, however long they take and however often a PC goes
offline in between. A server does it all its life, and a script while it runs. An old pipe cannot be
asked: there a call's turn ends with its command, and nothing is known of what it left.

Others see only the first word of a command, since the rest may hold a secret.

## From Python

The lock is inside `run`, `run_many` (`run.py`), `upload` and `download` (`transfer/files.py`), so a
script takes its turn like an agent. `lock` has no default: without it nothing runs.

```python
import asyncio

from pc_lock import hold

from meshless_mcp.following import followed
from meshless_mcp.pcs import SYSTEM, targets_of
from meshless_mcp.run import run


async def main():
    print(await run("pc-1", "Get-Date", 60, lock="shared"))
    async with hold(SYSTEM, await targets_of(["pc-1"]), "timing the installer") as mine:
        await run("pc-1", "...", 600, lock=mine)


asyncio.run(followed(main()))
```

`followed` hears from the PCs for as long as the script runs, and closes every connection at its
end. A script that seems to hang may be waiting for its turn: `python -m pc_lock` says for whom.
Our own short questions (`command.ask`) take no turn; they must change nothing.
