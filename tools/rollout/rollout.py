"""Updates MeshLess on PCs through MeshLess itself, then reports each one (see README.md)."""

import argparse
import asyncio
import base64
import json
import pathlib
import re
import sys

import asyncssh
import httpx

from meshless_mcp.link import close_all
from meshless_mcp.run import run

HERE = pathlib.Path(__file__).parent
UPDATE_SECONDS = 600  # download, reinstall and the service's restart, with room to spare
RETRY_SECONDS = 5
# Where both the update and the calls that follow it find its files: SYSTEM's temporary folder.
PATHS = ("$updateLog = Join-Path ([IO.Path]::GetTempPath()) 'MeshLess-update.log'\n"
         "$updateScript = Join-Path ([IO.Path]::GetTempPath()) 'MeshLess-update.ps1'\n")
STATUS = (HERE / "status.ps1").read_text(encoding="utf-8")


def launch_command(repo: str, ref: str) -> str:
    """Writes update.ps1 on the PC and starts it in a process of its own; answers its id."""
    script = base64.b64encode((HERE / "update.ps1").read_bytes()).decode("ascii")
    return (PATHS + f"[IO.File]::WriteAllBytes($updateScript, [Convert]::FromBase64String('{script}'))\n"
            "(Start-Process powershell.exe -WindowStyle Hidden -PassThru -ArgumentList "
            f"\"-NoProfile -ExecutionPolicy Bypass -File `\"$updateScript`\" -Repo {repo} -Ref {ref} "
            "-Log `\"$updateLog`\"\").Id")


def wait_command(pid: int) -> str:
    """Blocks until the update ends, then reports and removes its files."""
    return (f"Get-Process -Id {pid} -ErrorAction SilentlyContinue | ForEach-Object {{ $_.WaitForExit() }}\n"
            + PATHS + STATUS + "\nRemove-Item $updateLog, $updateScript -Force -ErrorAction SilentlyContinue")


def parsed(reply: dict) -> dict | None:
    """The status line of a call that ran to its end, or None."""
    if not (reply["complete"] and reply["exit_code"] == 0):
        return None
    try:
        return json.loads(reply["result"].strip().splitlines()[-1])
    except (IndexError, ValueError):
        return None


async def until_reported(device: str, command: str) -> dict:
    """The status `command` reports. Installing restarts the service and so cuts the call that
    waits, and the hub tells no client when a PC is back, so a cut call is made again."""
    deadline = asyncio.get_running_loop().time() + UPDATE_SECONDS
    while True:
        try:
            reply = await run(device, command, UPDATE_SECONDS)
        except (OSError, asyncssh.Error) as error:  # run() lets one lost while reading through
            reply = {"complete": False, "result": str(error), "exit_code": None}
        if (status := parsed(reply)) is not None:
            return status
        if asyncio.get_running_loop().time() > deadline:
            return {"error": reply["result"].strip()}
        await asyncio.sleep(RETRY_SECONDS)


async def update(device: str, repo: str, ref: str) -> dict:
    started = await run(device, launch_command(repo, ref), 60)
    if not (started["complete"] and started["result"].strip().isdigit()):
        return {"error": f"the update did not start: {started['result'].strip()}"}
    return await until_reported(device, wait_command(int(started["result"])))


async def latest_release(repo: str) -> tuple[str, str | None]:
    """The latest release's tag and its MeshLess-pipe.exe's SHA-256, which install.ps1 installs."""
    async with httpx.AsyncClient(timeout=15) as client:
        reply = await client.get(f"https://api.github.com/repos/{repo}/releases/latest")
        reply.raise_for_status()
    release = reply.json()
    digest = next((a.get("digest") for a in release["assets"] if a["name"] == "MeshLess-pipe.exe"), None)
    return release["tag_name"], digest and digest.removeprefix("sha256:")


def arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("devices", nargs="+", help="device ids, as list_devices gives them")
    parser.add_argument("--ref", default="main", help="the git ref whose install/ runs (default main)")
    parser.add_argument("--repo", default="Adi1231234/MeshLess", help="owner/name on GitHub")
    parser.add_argument("--dry-run", action="store_true", help="only report, change nothing")
    args = parser.parse_args()
    if not (re.fullmatch(r"[\w.-]+/[\w.-]+", args.repo) and re.fullmatch(r"[\w./-]+", args.ref)):
        parser.error("--repo and --ref may hold only letters, digits and . _ - /")
    return args


async def main() -> int:
    args = arguments()
    tag, sha256 = await latest_release(args.repo)
    print(f"latest release {tag}: {sha256}")
    try:
        if args.dry_run:
            reports = [parsed(r) or {"error": r["result"].strip()}
                       for r in await asyncio.gather(*(run(d, STATUS, 60) for d in args.devices))]
        else:
            reports = await asyncio.gather(*(update(d, args.repo, args.ref) for d in args.devices))
    finally:
        await close_all()
    for device, report in zip(args.devices, reports, strict=True):
        report["latest"] = report.get("sha256") == sha256
        print(device, json.dumps(report))
    good = all(r["latest"] and r.get("service") == "Running" and "failed" not in (r.get("update") or "")
               for r in reports)
    return 0 if good else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
