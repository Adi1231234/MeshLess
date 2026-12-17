"""The pipe's release on GitHub, found as the installer finds it (install/release.ps1, whose repo
and asset name are read from it, so they are written in one place)."""

import pathlib
import re

import httpx2

RELEASE_PS1 = (pathlib.Path(__file__).parent.parent.parent / "install" / "release.ps1").read_text(encoding="utf-8")
REPO = re.search(r"^\$PipeRepo = '([\w.-]+/[\w.-]+)'", RELEASE_PS1, re.MULTILINE)[1]
ASSET = re.search(r"^\$PipeAsset = '([\w.-]+)'", RELEASE_PS1, re.MULTILINE)[1]


async def release(version: str | None) -> tuple[str, str | None]:
    """The tag of release `version` (None: the latest) and its program's SHA-256, None when GitHub
    published none."""
    path = f"tags/{version}" if version else "latest"
    async with httpx2.AsyncClient(timeout=15) as client:
        reply = await client.get(f"https://api.github.com/repos/{REPO}/releases/{path}")
        if reply.status_code == httpx2.codes.NOT_FOUND:
            raise SystemExit(f"{REPO} has no release {version or '(none published)'}")
        reply.raise_for_status()
    found = reply.json()
    digest = next((a.get("digest") for a in found["assets"] if a["name"] == ASSET), None)
    return found["tag_name"], digest and digest.removeprefix("sha256:")
