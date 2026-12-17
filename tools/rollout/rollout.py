"""Updates MeshLess on PCs through MeshLess itself, then reports each one (see README.md)."""

import argparse
import asyncio
import base64
import json
import pathlib
import re
import sys

import httpx

from meshless_mcp.link import close_all
from meshless_mcp.run import run

HERE = pathlib.Path(__file__).parent
UPDATE_SECONDS = 600  # download, reinstall and the service's restart, with room to spare
RETRY_SECONDS = 5
# The installer's own paths, names and repo, so they are written in one place.
PIPE_PS1 = (HERE.parent.parent / "install" / "pipe.ps1").read_text(encoding="utf-8")
REPO = re.search(r"^\$PipeRepo = '([\w.-]+/[\w.-]+)'", PIPE_PS1, re.MULTILINE)[1]
STATUS = PIPE_PS1 + "\n" + (HERE / "status.ps1").read_text(encoding="utf-8")
# Where both the update and the calls that follow it find its files: SYSTEM's temporary folder.
PATHS = ("$updateResult = Join-Path ([IO.Path]::GetTempPath()) 'MeshLess-update.result'\n"
         "$updateScript = Join-Path ([IO.Path]::GetTempPath()) 'MeshLess-update.ps1'\n")


def launch_command(ref: str, version: str) -> str:
    """Writes update.ps1 on the PC and starts it in a process of its own; answers its id, which
    shows it started."""
    script = base64.b64encode((HERE / "update.ps1").read_bytes()).decode("ascii")
    return (PATHS + f"[IO.File]::WriteAllBytes($updateScript, [Convert]::FromBase64String('{script}'))\n"
            "(Start-Process powershell.exe -WindowStyle Hidden -PassThru -ArgumentList "
            f"\"-NoProfile -ExecutionPolicy Bypass -File `\"$updateScript`\" -Repo {REPO} -Ref {ref} "
            f"-Version {version} -Result `\"$updateResult`\"\").Id")


# Blocks until the update ends, then reports and removes its files. The update is found by its
# command line, not its process id: by the time a cut call is made again, the id of an update
# that has ended may belong to another process.
WAIT_AND_REPORT = (
    PATHS + "Get-CimInstance Win32_Process -Filter \"Name = 'powershell.exe'\" |\n"
    "    Where-Object CommandLine -like \"*$updateScript*\" |\n"
    "    ForEach-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue } |\n"
    "    ForEach-Object { $_.WaitForExit() }\n"
    + STATUS + "\nRemove-Item $updateResult, $updateScript -Force -ErrorAction SilentlyContinue")


def parsed(reply: dict) -> dict | None:
    """The status line of a call that ran to its end, or None. Its exit code says nothing: asking
    a pipe older than v0.8.4 for its version leaves 1."""
    if not reply["complete"]:
        return None
    try:
        status = json.loads(reply["result"].strip().splitlines()[-1])
    except (IndexError, ValueError):
        return None
    return status if isinstance(status, dict) else None


async def until_reported(device: str) -> dict:
    """How the update on `device` ended. Installing restarts the service and so cuts the call that
    waits, and the hub tells no client when a PC is back (README.md), so a cut call is made again
    until UPDATE_SECONDS have passed in all."""
    loop = asyncio.get_running_loop()
    deadline = loop.time() + UPDATE_SECONDS
    while True:
        reply = await run(device, WAIT_AND_REPORT, max(deadline - loop.time(), 1))
        if (status := parsed(reply)) is not None:
            return status
        if loop.time() >= deadline:
            return {"error": reply["result"].strip()}
        await asyncio.sleep(RETRY_SECONDS)


async def update(device: str, ref: str, version: str) -> dict:
    started = await run(device, launch_command(ref, version), 60)
    if not (started["complete"] and started["result"].strip().isdigit()):
        return {"error": f"the update did not start: {started['result'].strip()}"}
    return await until_reported(device)


async def release(version: str | None) -> tuple[str, str | None]:
    """The tag of release `version` (None: the latest) and its MeshLess-pipe.exe's SHA-256."""
    path = f"tags/{version}" if version else "latest"
    async with httpx.AsyncClient(timeout=15) as client:
        reply = await client.get(f"https://api.github.com/repos/{REPO}/releases/{path}")
        reply.raise_for_status()
    release = reply.json()
    digest = next((a.get("digest") for a in release["assets"] if a["name"] == "MeshLess-pipe.exe"), None)
    return release["tag_name"], digest and digest.removeprefix("sha256:")


def arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("devices", nargs="+", help="device ids, as list_devices gives them")
    parser.add_argument("--ref", default="main", help="the git ref whose install/ runs (default main)")
    parser.add_argument("--version", help="the pipe release to install, e.g. v0.8.4 (default the latest)")
    parser.add_argument("--dry-run", action="store_true", help="only report, change nothing")
    args = parser.parse_args()
    if not all(re.fullmatch(r"[\w./-]+", v) for v in (args.ref, args.version or "latest")):
        parser.error("--ref and --version may hold only letters, digits and . _ - /")
    return args


async def main() -> int:
    args = arguments()
    tag, sha256 = await release(args.version)
    print(f"release {tag}: {sha256}")
    try:
        if args.dry_run:
            reports = [parsed(r) or {"error": r["result"].strip()}
                       for r in await asyncio.gather(*(run(d, STATUS, 60) for d in args.devices))]
        else:
            reports = await asyncio.gather(*(update(d, args.ref, tag) for d in args.devices))
    finally:
        await close_all()
    for device, report in zip(args.devices, reports, strict=True):
        report["at_release"] = report.get("sha256") == sha256
        print(device, json.dumps(report))
    good = all(r["at_release"] and r.get("service") == "Running" and r.get("update", "ok") == "ok"
               for r in reports)
    return 0 if good else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
