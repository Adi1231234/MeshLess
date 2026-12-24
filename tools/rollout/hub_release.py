"""Which release the hub names in the installer it hands out (docs/protocol.md, `POST /api/installer`):
found as the hub is deployed (worker/release), so after a new release it is the old one until then."""

import re

import httpx2

from meshless_mcp import hub


async def behind(tag: str, sha256: str | None) -> str | None:
    """What is wrong when a PC added from the site would not get release `tag`; None when it would."""
    try:
        script = await hub.installer()
    except httpx2.HTTPError as error:
        return f"the hub did not say which release new PCs get: {error}"
    named = dict(re.findall(r"^\$Pipe(Version|Sha256) = '([^']*)'\r?$", script or "", re.MULTILINE))
    # With no installer, or with none named in it (the PC finds the latest itself), nothing is behind.
    if not named or named == {"Version": tag, "Sha256": sha256}:
        return None
    return f"new PCs still get {named.get('Version')}, not the latest {tag}: deploy the hub (worker/README.md)"
