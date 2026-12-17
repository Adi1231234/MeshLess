"""The hub's HTTP API (docs/protocol.md): which PCs exist, and waiting for one to connect."""

import httpx2

from .config import config

QUICK_SECONDS = 15  # a request the hub answers at once


async def _get(path: str, params: dict, timeout: float) -> httpx2.Response:
    cfg = config()
    async with httpx2.AsyncClient(timeout=timeout) as client:
        reply = await client.get(f"{cfg.hub}{path}", params=params,
                                 headers={"Authorization": f"Bearer {cfg.token}"})
        reply.raise_for_status()
        return reply


async def devices() -> list[dict]:
    """Every enrolled PC, as the hub lists it."""
    return (await _get("/api/devices", {}, QUICK_SECONDS)).json()


async def connected(device: str, after: str | None, wait: float) -> str | None:
    """When `device` connected, once it has connected after `after` (its `connectedAt`, an ISO
    time; None: from now). The hub answers the moment it connects, so this waits on that event;
    None when `wait` seconds pass first."""
    params = {"id": device, "wait": round(wait)} | ({"after": after} if after else {})
    reply = await _get("/api/devices/connected", params, wait + QUICK_SECONDS)
    return reply.json()["connectedAt"] if reply.status_code == httpx2.codes.OK else None
