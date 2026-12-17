"""Updates MeshLess on PCs through MeshLess itself, then reports each one (see README.md)."""

import argparse
import asyncio
import base64
import json
import pathlib
import re
import sys

import httpx2
from github import REPO, release

from meshless_mcp import hub
from meshless_mcp.link import close_all
from meshless_mcp.outcome import succeeded
from meshless_mcp.run import Reply, run

HERE = pathlib.Path(__file__).parent
UPDATE_SECONDS = 600  # download, reinstall and the service's restart, with room to spare
# The installer's own paths and names, so they are written in one place.
PIPE_PS1 = (HERE.parent.parent / "install" / "pipe.ps1").read_text(encoding="utf-8")
STATUS_PS1 = (HERE / "status.ps1").read_text(encoding="utf-8")
STATUS = PIPE_PS1 + "\n" + STATUS_PS1
# Where both the update and the calls that follow it find its files: MeshLess's data folder, which
# only SYSTEM and administrators can write. Not SYSTEM's temporary folder (C:\Windows\Temp), where
# any user can make a file of a name known in advance, keep it writable, and so have SYSTEM run it.
PATHS = (PIPE_PS1 + "\n$updateResult = Join-Path $MeshLessData 'update.result'\n"
         "$updateScript = Join-Path $MeshLessData 'update.ps1'\n")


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
    + STATUS_PS1)


def parsed(reply: Reply) -> dict | None:
    """The status line of a call that worked, or None."""
    if not succeeded(reply):
        return None
    try:
        status = json.loads(reply["result"].strip().splitlines()[-1])
    except (IndexError, ValueError):
        return None
    return status if isinstance(status, dict) else None


async def until_reported(device: str, since: str | None) -> dict:
    """How the update on `device` ended. Installing restarts the service and so cuts the call that
    waits; the call is made again once the PC has connected to the hub anew (later than `since`,
    its last `connectedAt`), which the hub tells the moment it happens. UPDATE_SECONDS in all."""
    loop = asyncio.get_running_loop()
    deadline = loop.time() + UPDATE_SECONDS
    while True:
        reply = await run(device, WAIT_AND_REPORT, max(deadline - loop.time(), 1))
        if (status := parsed(reply)) is not None:
            return status
        left = deadline - loop.time()
        try:
            since = await hub.connected(device, since, left) if left > 0 else None
        except httpx2.HTTPError as error:  # this PC's report, not the end of every PC's
            return {"error": f"{reply['result'].strip()} Waiting on the hub for it failed: {error}"}
        if since is None:
            return {"error": f"{reply['result'].strip()} It did not connect to the hub again in time."}
        print(f"{device}: connected again at {since}", flush=True)


async def update(device: str, ref: str, version: str, since: str | None) -> dict:
    started = await run(device, launch_command(ref, version), 60)
    if not (succeeded(started) and started["result"].strip().isdigit()):
        return {"error": f"the update did not start: {started['result'].strip()}"}
    return await until_reported(device, since)


def at_release(report: dict, sha256: str | None) -> bool:
    """Does the PC run the release's program? Never known when GitHub published no SHA-256 for it,
    nor for a report with none (an error)."""
    return sha256 is not None and report.get("sha256") == sha256


async def status(device: str) -> dict:
    reply = await run(device, STATUS, 60)
    return parsed(reply) or {"error": reply["result"].strip()}


async def skipped(report: dict, tag: str) -> dict:
    return {**report, "skipped": f"already at {tag}"}


def arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("devices", nargs="+", help="device ids, as list_devices gives them")
    parser.add_argument("--ref", default="main", help="the git ref whose install/ runs (default main)")
    parser.add_argument("--version", help="the pipe release to install, e.g. v0.8.4 (default the latest)")
    parser.add_argument("--dry-run", action="store_true", help="only report, change nothing")
    parser.add_argument("--force", action="store_true",
                        help="reinstall a PC that already runs the release (default: leave it alone)")
    args = parser.parse_args()
    if not all(re.fullmatch(r"[\w./-]+", v) for v in (args.ref, args.version or "latest")):
        parser.error("--ref and --version may hold only letters, digits and . _ - /")
    args.devices = list(dict.fromkeys(args.devices))  # two updates at once on one PC would collide
    return args


async def main() -> int:
    args = arguments()
    tag, sha256 = await release(args.version)
    print(f"release {tag}: {sha256}")
    try:
        reports = await asyncio.gather(*(status(d) for d in args.devices))
        if not args.dry_run:
            # A PC at the release, its service running, has nothing to gain: reinstalling would only
            # restart the service and cut what runs through it.
            since = {d["id"]: d["connectedAt"] for d in await hub.devices()}
            reports = await asyncio.gather(*(
                skipped(r, tag) if not args.force and at_release(r, sha256) and r.get("service") == "Running"
                else update(d, args.ref, tag, since.get(d)) for d, r in zip(args.devices, reports, strict=True)))
    finally:
        await close_all()
    for device, report in zip(args.devices, reports, strict=True):
        report["at_release"] = at_release(report, sha256)
        print(device, json.dumps(report))
    good = all(r["at_release"] and r.get("service") == "Running" and r.get("update", "ok") == "ok"
               for r in reports)
    return 0 if good else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
