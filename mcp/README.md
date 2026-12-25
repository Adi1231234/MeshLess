# mcp: MeshLess for AI agents

An MCP server that runs PowerShell and moves files on MeshLess PCs. Each call reaches the PC
over SSH, through a direct connection that `MeshLess-pipe forward` opens; the hub only
introduces the two ends.

Libraries: [mcp](https://pypi.org/project/mcp/) 2 (`MCPServer`), [asyncssh](https://pypi.org/project/asyncssh/)
(SSH and SFTP), [httpx2](https://pypi.org/project/httpx2/) (the hub's API; the HTTP client mcp itself uses).

## Tools

Every call that touches a PC says in `lock` whether it needs the PC to itself, and waits for its
turn; `hold`, `release`, `wait_run` and `stop_run` go with it: [docs/turns.md](docs/turns.md), also
for scripts.

- `list_devices`: every PC, whether it is online or being uninstalled, and who uses it now.
- `run_command`: PowerShell on one or many PCs at once, with a real timeout, as SYSTEM.
  With `background` it goes on by itself on the PC.
- `run_command_as_user`: the same, as the person signed in at the screen; `show_window=True`
  also shows it to them in a console window that closes when it ends.
- `device_toast`: a notification on that person's screen.
- `upload_file`, `download_file`: a file or a whole folder (64 files in flight at once, see
  `transfer/tree.py`), folders made as needed. Each file is written beside its target as
  `<target>.meshless-part` and renamed over it only once all of it arrived
  (`transfer/replace.py`), so a cut transfer leaves the old file whole. A file of 1 MiB or more
  is left alone when the target already holds it (same size and SHA-256, hashed on the PC), is
  sent gzip-packed when samples say that saves a fifth of it and 1 MiB, and keeps its part when
  cut, so the next try goes on from there (`transfer/__init__.py`). A smaller cut upload's parts
  are removed in a new session, since Windows deletes no file the cut session still holds open;
  only a PC out of reach keeps them. A file that replaces another takes its folder's
  permissions, not the old file's. A cancelled call cancels the transfer once, so it can close
  its files and clean up (`pc_lock.once`). A path on the PC must be absolute (`paths.py`): pkg/sftp
  resolves any other from a drive's root. The reply names where the file landed (inside a folder
  it was given), and a transfer cut because the connection was lost says so, as `run_command`
  does (`lost.py`).
- `probe_devices`, `device_info` (with the PC's MeshLess-pipe version).
- `device_power`: reboot, shut down or sleep, and refuses without `confirm=True`. It asks the PC's
  pipe over its `control` channel (`control.py`), as the site does, so there is one way to do it
  and one `power` event in the hub's log. Nothing wakes a PC again.

A failure the model can act on (a PC out of reach, a missing file, the hub) reaches it with its
message (`tool` in `app.py`); mcp 2 shows nothing of any other exception.

## Run

```
uv sync
MESHLESS_HUB=https://hub.example.workers.dev uv run MeshLess-mcp
```

It also reads `MESHLESS_TOKEN` (or the file `~/.MeshLess/client-token`), `MESHLESS_KEY`
(default `~/.MeshLess/id_ed25519`) and `MESHLESS_PIPE` (default: `MeshLess-pipe` on PATH).

### One server for every client (`shared/`)

By default each client starts its own copy, on stdio. With a port in `MCP_HTTP_PORT` one process
serves them all, over Streamable HTTP at `http://127.0.0.1:<port>/mcp`:

```
MCP_HTTP_PORT=47000 MESHLESS_HUB=https://hub.example.workers.dev uv run MeshLess-mcp
```

- **Who can use it.** It listens on 127.0.0.1 only, and refuses a `Host` that is not its own and
  any `Origin`, so no web page reaches it, DNS rebinding included. There is no sign-in: **any
  program on this machine that can open the port, whichever account runs it, can run commands as
  SYSTEM on every PC**, without `MESHLESS_TOKEN` or the key. Share it only on a machine where every
  account and program may do that.
- **One client's calls are its own.** A client that cancels a call, or goes, stops that call's
  command on the PC and no other, in protocol 2026-07-28 and in the older ones (`calls.py`).
- **Local paths** (`local_path`) must be absolute: the server does not run in the client's folder.
- **New code.** Once a `.py` or `.ps1` file of the package changes, the server ends as soon as no
  call or transfer runs, with exit code 0, and whoever started it should start it again
  (`newcode.py`). A call that comes as it ends gets HTTP 503 before anything runs.

### The client pipe

Each call runs `MeshLess-pipe forward`, the same program the PCs run, so the operator keeps one,
for example at `~/.MeshLess/MeshLess-pipe.exe` with `MESHLESS_PIPE` pointing at it. Install and
update it with the installer's own checks: GitHub's SHA-256 (`install/release.ps1`), the publisher's
signature (`publisher.ps1`), then the version (`trial.ps1`). Windows will not overwrite a program a
process runs (a call in flight runs it), but lets it be renamed, so the old one is renamed aside, as
`install/swap.ps1` does. In PowerShell, from the root of an up-to-date checkout (one block, so a
failed check stops the rest):

```
& {
    $ErrorActionPreference = 'Stop'
    foreach ($part in 'lib', 'release', 'publisher', 'trial') { . ".\install\$part.ps1" }
    $pipe = "$HOME\.MeshLess\MeshLess-pipe.exe"; $id = [guid]::NewGuid().ToString('N')
    $new = "$(New-Item -ItemType Directory "$(Split-Path $pipe)\new-$id")\MeshLess-pipe.exe"
    Assert-PipeProgram $new (Save-ReleasePipe '' $new)
    if (Test-Path $pipe) { Move-Item $pipe "$pipe.$id.old" }
    Move-Item $new $pipe; & $pipe version
    Remove-Item (Split-Path $new), "$pipe.*.old" -ErrorAction SilentlyContinue   # one still running stays until next time
}
```

## Test

```
uv run pytest       # the pure parts, tools/ too, and on Windows the runner itself (test_runner_windows.py)
uv run ruff check
```

Tests that need Windows carry the `windows` marker (and skip elsewhere); CI runs them on their own
Windows job, `uv run pytest -m windows`.

Talking to a PC is checked live, by calling each tool against a real one.

## How a command runs (`remote/`)

The SSH server inside MeshLess-pipe runs it as SYSTEM, the way Windows' own sshd would:

- It starts a command through `cmd.exe`, whose line holds 8191 characters. Only a short
  launch line (the reader) goes there; the runner and the command follow on stdin, of any length.
- It runs each command in a Windows job: when the channel closes before the command ends (a
  timeout, a cut connection, the MCP gone), it ends the command and everything it started. When
  the command ends normally, what it left running (`Start-Process`) goes on, and keeps the PC in
  use until it is over (`docs/turns.md`).

Starting PowerShell and the runner takes about 0.25 s, so `spare.py` does it ahead: for each PC
and account the next call's PowerShell is started, gets ready (`ready.ps1`) and waits for its
command line, so a warm call costs one round trip plus the command, and one more when the PC was
not heard from for 5 s: it is asked whether it is still there before anything is sent
(`link.py`). One unused for 10 minutes is closed. The PC's `command-run` event counts from the
command's arrival, and there is none for an unused one (`MESHLESS_AHEAD`,
[docs/protocol.md](../docs/protocol.md)). One for the person at the screen checks, once its
command arrives, that its session is still the one at the screen (`as_user.ps1`); if not,
`command.py` runs the command in a new one.

The command runs in the runner's own PowerShell (`invoke.ps1`), so `exit N` gives its code and
every stream arrives in order, with what goes straight to the process's stderr (`[Console]::Error`,
a program started with `-NoNewWindow`). It runs as `powershell.exe -File` runs a script: it is the
function `command`, alone in a pipeline ending in `Out-Default`, so the console host shows errors
and warnings (`WARNING: ...`) as for a script, 160 columns wide, and a top-level `Write-Error`
names `command` as its source, not the whole text and no line of the runner. As in a script, an
error that stops one statement lets the next one run; no `try` encloses the command, since inside
one it would stop the whole command. Its output is written as UTF-8, so Hebrew
arrives intact. The exit code is all 32 bits, signed as PowerShell shows it (-1073741819 for a crashed program): asyncssh keeps only 8 bits of an SSH exit
status, as on POSIX, so the runner writes the code on stderr last and `command.py` takes it from there.
How long a warm command takes depends on the line's round trip: see "The command channel" in
[docs/findings.md](../docs/findings.md).

The SSH server reports every command's exit status, so a call that ends without one lost its
connection first (the PC's service restarted, the path died): it returns `complete=False` with the
output that arrived, since the command may or may not have finished, never an exception. A call
its client cancels closes its channel, which stops the command on the PC like a timeout does.

The MCP ends a forward by closing its stdin, never by killing it first, so that it can tell the PC,
which then ends the session and what runs in it at once.
