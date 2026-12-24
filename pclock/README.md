# pc_lock - whose turn it is on each PC

Two MCP servers (MeshLess's and one for MeshCentral) let many AI agents run commands on the same
PCs. This package makes them take turns: every call says whether it needs the PC to itself, waits
in one line per PC, and what it leaves running keeps the PC in use until the PC itself says it is
over. It knows nothing of either system: each server passes in how to ask a PC about a run and how
to stop one.

There is no service. The state is one SQLite file per Windows user, `%LOCALAPPDATA%\pc-lock\lock.db`;
named Windows events wake whoever waits. Nothing polls.

Libraries: [pywin32](https://github.com/mhammond/pywin32) (events, process handles, changed files),
[psutil](https://github.com/giampaolo/psutil) (which chat is at the other end of a connection),
[anyio](https://github.com/agronholm/anyio) (clean up in a cancelled call). It works on Windows
only; it can be imported elsewhere.

## `lock`, on every call that touches a PC
- `"shared"`: others may use the PC at the same time.
- `"alone"`: waits until nothing else runs there, and everyone after it waits.
- `"h12"` or `"r15"`, a hold or a run of the same chat: runs inside it, at once.

A PC's line is served in order: a `"shared"` call that comes after a waiting `"alone"` one waits too.

`background`, on a command: `"until_done"` (goes on when the chat closes), `"with_me"` (stopped with
its agent or chat) or `"stays_on"` (a server meant to stay: holds nothing, is not followed and never
stopped by us).

## What a server does

Everything both servers do the same way is here, so a server holds only what depends on its
transport: how to reach a PC, how to send a command, how to ask about a run.

```python
from pc_lock import Target, Turn, each, first_word, followed, in_use, meanwhile, once, target_of
from pc_lock.arguments import Background, Lock, LockAlone, LockServer  # these two need mcp,
from pc_lock.tools import add_tools, caller_of  # the extra "server"
```

**1. Says which PC it is.** A PC's key is its Windows `MachineGuid`, the same in both systems. The
server only reads it on the PC; `ask` is awaited only if no server ever saw this device before.
What `ask` raises comes through, and an empty answer is a `ConnectionError`. The name is only for
texts.

```python
target = await target_of("meshless", device_id, "pc-1", ask)  # ask() -> the MachineGuid as read
```

`pc_key` and `remember` are its two halves, for a server that learns the id in another way.

**2. Takes the lock as an argument.** Tools declare `lock: Lock = ""` (`LockAlone` if they always
need the PC alone) and `background: Background = None`, on a `LockServer`: it lists `lock` as
required, while a client with an older tool list still gets the refusal that says what to pass.

**3. Runs a call in its turn**, on each of its devices:

```python
async def one(device: str, turn: Turn) -> Reply:  # called when it is this call's turn there
    reply = await send_the_command(...)           # its timeout starts now
    turn.over(left=["setup.exe (4120)"])          # the PC said it ended, and what it left running
    return reply

ended = await each("meshless", reachable, devices, lock, f"run_command: {first_word(command)}", one,
                   ref=refs.__getitem__, background=None, caller=caller_of(ctx))
for device, end in ended.items():  # (what `one` returned, turn.note()), or the exception there
```

- `reachable(devices)` returns for each a `Target`, or the exception that says why it cannot be
  reached: a PC that is off should fail at once and not after its turn came.
- One device's failure, whatever it is, does not lose what was done on the others.
- A cancelled call cancels each `one` once and waits for its cleanup (`once`, which other work can
  use too: mcp cancels a call again at every await).
- `turn.note()` is `{"beside": [...], "running": None or a text}`; `meanwhile(beside)` is the same
  as the end of a one-line reply.
- `ref(device)` is the server's own name for the work on that PC, made before the command is sent,
  so that it can be asked about later, even by a restarted server. It is any text. Without `ref`
  nothing can be left behind (a file).
- All PCs of a call join their lines together, and each PC starts at its own turn.
- `turn.over()` is the PC's own word and nothing else: the command ended and nothing it started
  still runs. With `left`, the rest becomes a run and is followed.
- With `background`, call `turn.goes_on(log)` once the PC started the command, or `turn.over()` if
  the PC said it did not.
- A block that ends without either (cancelled, connection lost, an exception) becomes a run too:
  the PC counts as in use until it says otherwise.
- `why` is shown to other agents and kept in the file while the row lives: no secrets in it, so of
  a command only its `first_word`.
- A refusal is `Refused`, a `RuntimeError` whose message is for the agent. mcp passes on the text of
  a `ToolError` only, so the server's decorator must turn it into one, for its own tools and for
  the four below. A tool that always needs the PC alone calls `check(lock, alone=True)` first.
- While a call waits, `caller_of(ctx)` reports progress, counted in seconds since `caller_of` was
  called. Progress must rise, so a server that reports its own should call `caller_of` once, at the
  start of the tool, and count from there too.

`each` is built on `check` and `using`, which is there for a call that does not fit it. Every turn
must be over before its block ends, also when one PC fails: a plain `gather` that raises leaves the
others running.

```python
check(lock)
async with using("meshless", targets, lock, why="...") as turns:  # one Turn per PC, by its key
    async with turns[target.pc] as turn:
        ...
```

**4. Follows what is left running**, for as long as the server lives. `followed` returns what the
server's own work returned. If the following fails, it ends the work with that error: without it,
nobody asks the PCs about this server's runs. Any number of processes may follow one system: one of
them does the work for all, and when it ends or is killed the next one takes it over. So a script
can follow too, for as long as it runs, and does not depend on a server.

```python
class Runs:
    async def wait(self, ref: str) -> tuple[int | None, str]: ...  # exit code, end of its log
    async def stop(self, ref: str) -> None: ...


await followed("meshless", Runs(), server.run_stdio_async())
```

- `wait(ref)` returns only on the PC's word that nothing of that run is left. A lost connection or
  a PC that is off is not the end: it waits until the PC is back (an event, not a timer) and asks
  again. A `ref` the PC does not know, or from before its last start, is over: `(None, "why")`.
  If it raises, the row stays, and it is asked again at the next change or the next one who waits.
  It is cancelled when an agent released the run.
- `stop(ref)` ends the run with everything it started, and may be called more than once. The row
  goes when `wait` returns, not when `stop` does.
- Both may be called in a different process than the one that started the run.

**5. Has the four tools**, the same in both servers: `hold(devices, why)`, `release(id)`,
`wait_run(run)` and `stop_run(run)`.

```python
async def targets_of(devices: list[str]) -> list[Target]: ...  # ref is not used here


add_tools(tool, "meshless", targets_of)  # tool: the server's own decorator
```

**6. Shows who uses a PC** in `list_devices`: `(await in_use("meshless")).get(device_id)` is
`"alone, 12 min, h12: timing the installer; 3 waiting"`, or None.

The server's new-code watch must include this package's folder: a process whose `pc_lock` is older
than the file refuses every call and says "restart this server".

## From a Python script
Without `caller`, the owner is the chat the script runs in (`CLAUDE_PID`), or else the script's own
process. A hold made this way always ends with the script.

```python
async with hold("meshless", targets, "timing the installer") as h:
    await run(..., lock=h)
```

## When things end
- A hold ends with `release`, or when its agent's turn ends or is stopped, or its chat closes. It
  has no time limit.
- A run ends when the PC says so. It is stopped when its agent is stopped or its chat closes,
  except `"until_done"`. An ended turn does not stop it.
- A run that outlives its hold keeps the hold's place: those behind the hold still wait for it.
- A killed server's running calls become runs, and its waiting ones leave the line.

`agent.py` reads whose call it is, and when a turn ended, from Claude Code's own files, whose format
is not documented. If that fails, a hold or run belongs to the chat's process alone, and `hold`
answers that it ends when the chat closes.

## By hand
```
python -m pc_lock               every PC in use, who has it and who waits
python -m pc_lock free <pc>     stops and removes what has that PC (its name or key); a hold over
                                several PCs ends on all of them
python -m pc_lock wait <id>     returns when that run or hold ended
```

## Test
`uv run pytest` and `uv run ruff check`. The tests use a file of their own (`PC_LOCK_FILE`).
`PC_LOCK_ROUNDS=300 uv run pytest -s tests/test_many.py` is a longer run of many calls at once.
