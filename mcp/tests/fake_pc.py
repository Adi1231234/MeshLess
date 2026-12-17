"""The ops transfer/pc/ runs on a PC (check, pack, unpack), done instead on a FakeSFTP's files,
with the rule gz.py and pack.ps1 share."""

import gzip
import hashlib

from meshless_mcp import paths
from meshless_mcp.transfer import gz, pc

CACHE = "/C:/ProgramData/MeshLess/transfers/key.gz"


def acting(monkeypatch, sftp) -> list[str]:
    """Every pc.call is done on `sftp`; returns the list of ops called, in order."""
    ops = []

    def sha(path: str, count: int = -1) -> str | None:
        data = sftp.files.get(paths.sftp(path))
        return None if data is None else hashlib.sha256(data if count < 0 else data[:count]).hexdigest()

    def check(job: dict) -> dict:
        same = bool(job["sha"]) and sha(job["target"]) == job["sha"]
        return {"same": same, "prefix": sha(job["part"], job["count"]) if job["count"] else None}

    def unpack(job: dict) -> dict:
        data = gzip.decompress(sftp.files.pop(paths.sftp(job["packed"])))
        assert len(data) == job["size"]
        sftp.files[paths.sftp(job["part"])] = data
        return {}

    def pack(job: dict) -> dict:
        if job["sha"] and sha(job["source"]) == job["sha"]:
            return {"same": True}
        data = sftp.files[paths.sftp(job["source"])]
        packed = gzip.compress(data, gz.LEVEL, mtime=0)
        worth = len(data) - len(packed) >= max(job["least"], len(data) * job["share"])
        if worth:
            sftp.files[CACHE] = packed
        fetch = paths.windows(CACHE) if worth else job["source"]
        count = job["counts"]["packed" if worth else "raw"]
        return {"same": False, "packed": worth, "fetch": fetch, "size": len(packed if worth else data),
                "prefix": sha(fetch, count) if count else None}

    async def call(_device: str, op: str, job: dict, _size: int) -> dict:
        ops.append(op)
        return {"check": check, "unpack": unpack, "pack": pack}[op](job)
    monkeypatch.setattr(pc, "call", call)
    return ops
