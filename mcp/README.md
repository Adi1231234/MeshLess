# mcp: meshless for AI agents

An MCP server that runs PowerShell and moves files on meshless PCs. Each call reaches the PC
over SSH, through a direct connection that `meshless-pipe forward` opens; the hub only
introduces the two ends.

Libraries: [mcp](https://pypi.org/project/mcp/) (FastMCP), [asyncssh](https://pypi.org/project/asyncssh/)
(SSH and SFTP), [httpx](https://pypi.org/project/httpx/) (the hub's API).

## Tools

- `list_devices`: every PC and whether it is online.
- `run_command`: PowerShell on one or many PCs at once, with a real timeout.
- `upload_file`, `download_file`: a file or a whole folder, folders made as needed.
- `probe_devices`, `device_info`, `device_power` (refuses without `confirm=True`).

## Run

```
uv sync
MESHLESS_HUB=https://hub.example.workers.dev uv run meshless-mcp
```

It also reads `MESHLESS_TOKEN` (or the file `~/.meshless/client-token`), `MESHLESS_KEY`
(default `~/.meshless/id_ed25519`) and `MESHLESS_PIPE` (default: `meshless-pipe` on PATH).

## How a command runs (`remote/`)

Four things found on Windows' own sshd decided the shape, each measured on a real PC:

- sshd starts a command through `cmd.exe`, whose line holds 8191 characters. Only a short
  launch line goes there; the runner and the command follow on stdin, of any length.
- sshd puts a command in a job that ends every process in it when the command ends, so a
  program left running on purpose (`Start-Process`) died too. The job allows breakaway, so
  `boot.ps1` starts the runner outside it.
- sshd leaves a command running when its channel closes. So the runner holds its own job and
  watches stdin: when stdin closes before the command ends (a timeout, a cut connection, the MCP
  gone), it ends the job, which stops everything the command started.
- `[Console]::In` under sshd never returns from a read that started before data arrived, not
  even at the end of input. A `FileStream` on the same handle works.

The command runs in the runner's own PowerShell (`invoke.ps1`), so `exit N` gives its code and
every stream is merged in order. Its output is written as UTF-8, so Hebrew arrives intact.
A command takes about 0.3-0.6 s on a warm connection.
