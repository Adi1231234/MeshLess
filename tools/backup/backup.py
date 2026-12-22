"""Saves a copy of the hub's devices on this computer, for restoring them on the site (see README.md)."""

import argparse
import contextlib
import json
import pathlib
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from datetime import UTC, datetime

FOLDER = pathlib.Path.home() / ".MeshLess"
# Cloudflare's own command line; the Worker, class and object are worker/wrangler.jsonc's and index.ts's.
EXPORT = ["--yes", "cf@1.3.0", "durable-objects", "export",
          "--worker", "meshless-hub", "--class", "Hub", "--name", "hub"]
COLUMNS = ("id", "name", "public_key", "state", "state_at")


def export(target: pathlib.Path, timestamp: str | None) -> None:
    """The hub's whole database, as it is now or was at `timestamp`, into `target`."""
    npx = shutil.which("npx")
    if not npx:
        raise SystemExit("npx not found: install Node.js")
    at = ["--timestamp", timestamp] if timestamp else []
    # npx.cmd starts in cmd.exe, so nothing typed by hand reaches it but the timestamp (checked in main).
    done = subprocess.run([npx, *EXPORT, *at, "-o", str(target)], check=False, stdout=sys.stderr)
    if done.returncode or not target.exists():
        raise SystemExit(f"Cloudflare's export failed (exit code {done.returncode}); nothing was saved")


def read_devices(database: pathlib.Path) -> list[dict]:
    """What a PC needs to connect again, for each device in the hub's database."""
    with contextlib.closing(sqlite3.connect(database)) as db:
        rows = db.execute(f"SELECT {', '.join(COLUMNS)} FROM devices ORDER BY id").fetchall()
    return [dict(zip(COLUMNS, row, strict=True)) for row in rows]


def save(devices: list[dict], taken_at: datetime, folder: pathlib.Path) -> pathlib.Path:
    """Writes the copy under the time it is of; an empty one is refused, never saved as if it were good."""
    if not devices:
        raise SystemExit("the hub lists no devices: nothing was saved, and older copies are as they were")
    path = folder / f"hub-devices-{taken_at:%Y-%m-%dT%H%M%SZ}.json"
    copy = {"taken_at": f"{taken_at:%Y-%m-%dT%H:%M:%SZ}", "devices": devices}
    path.write_text(json.dumps(copy, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return path


def moment(text: str) -> datetime:
    """A time as ISO 8601 with its offset ("2026-01-02T03:04:05Z")."""
    at = datetime.fromisoformat(text)
    if at.tzinfo is None:
        raise ValueError(text)
    return at.astimezone(UTC)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--timestamp", type=moment, help="the devices as they were then, up to 30 days back")
    at = parser.parse_args().timestamp
    taken_at = at or datetime.now(UTC)
    FOLDER.mkdir(exist_ok=True)
    # The whole database also holds the event log (people's emails and IPs) and a secret of the
    # hub's: it stays in this person's own folder and is deleted as soon as the devices are read.
    with tempfile.TemporaryDirectory(dir=FOLDER, prefix="export-") as folder:
        database = pathlib.Path(folder) / "hub.sqlite"
        export(database, f"{at:%Y-%m-%dT%H:%M:%SZ}" if at else None)
        devices = read_devices(database)
    path = save(devices, taken_at, FOLDER)
    print(f"{path}: {len(devices)} devices: {', '.join(device['name'] for device in devices)}")


if __name__ == "__main__":
    main()
