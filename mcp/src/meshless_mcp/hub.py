"""The hub's HTTP API: which PCs exist and which are connected to it right now."""

import httpx

from .config import config


async def devices() -> list[dict]:
    """Every enrolled PC, as the hub lists it (worker/README.md)."""
    cfg = config()
    async with httpx.AsyncClient(timeout=15) as client:
        reply = await client.get(f"{cfg.hub}/api/devices", headers={"Authorization": f"Bearer {cfg.token}"})
        reply.raise_for_status()
        return reply.json()
