"""The hub's HTTP API (docs/protocol.md): which PCs exist, waiting for one to
connect, and the installer for a new one."""

import httpx2

from .config import config

QUICK_SECONDS = 15  # a request the hub answers at once


async def _ask(method: str, path: str, params: dict, timeout: float) -> httpx2.Response:
    cfg = config()
    async with httpx2.AsyncClient(timeout=timeout) as client:
        reply = await client.request(method, f"{cfg.hub}{path}", params=params,
                                     headers={"Authorization": f"Bearer {cfg.token}"})
        reply.raise_for_status()
        return reply


async def devices() -> list[dict]:
    """Every enrolled PC, as the hub lists it."""
    return (await _ask("GET", "/api/devices", {}, QUICK_SECONDS)).json()


async def connected(device: str, after: str | None, wait: float) -> str | None:
    """When `device` connected, once it has connected after `after` (its `connectedAt`, an ISO
    time; None: from now). The hub answers the moment it connects, so this waits on that event;
    None when `wait` seconds pass first."""
    params = {"id": device, "wait": round(wait)} | ({"after": after} if after else {})
    reply = await _ask("GET", "/api/devices/connected", params, wait + QUICK_SECONDS)
    return reply.json()["connectedAt"] if reply.status_code == httpx2.codes.OK else None


async def installer() -> str | None:
    """The installer the site hands out for a new PC; None from a hub not set up to make one."""
    try:
        return (await _ask("POST", "/api/installer", {}, QUICK_SECONDS)).text
    except httpx2.HTTPStatusError as error:
        if error.response.status_code == httpx2.codes.SERVICE_UNAVAILABLE:
            return None
        raise
