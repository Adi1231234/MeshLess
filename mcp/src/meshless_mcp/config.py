"""Where the hub is and what this operator signs in with, from the environment.

MESHLESS_HUB    the hub URL (required)
MESHLESS_TOKEN  the client token (default: the file ~/.MeshLess/client-token)
MESHLESS_KEY    the SSH private key (default ~/.MeshLess/id_ed25519)
MESHLESS_PIPE   the MeshLess-pipe program (default: found on PATH)
"""

import os
import shutil
from dataclasses import dataclass
from functools import cache
from pathlib import Path

HOME = Path.home() / ".MeshLess"


@dataclass(frozen=True)
class Config:
    hub: str
    token: str
    key: Path
    pipe: str


def _token() -> str:
    return os.environ.get("MESHLESS_TOKEN") or (HOME / "client-token").read_text().strip()


def _needed(value: str | None, missing: str) -> str:
    if not value:
        raise RuntimeError(missing)
    return value


@cache
def config() -> Config:
    return Config(
        hub=_needed(os.environ.get("MESHLESS_HUB"), "MESHLESS_HUB is not set: set it to the hub's URL").rstrip("/"),
        token=_token(),
        key=Path(os.environ.get("MESHLESS_KEY") or HOME / "id_ed25519"),
        pipe=_needed(os.environ.get("MESHLESS_PIPE") or shutil.which("MeshLess-pipe"),
                     "MeshLess-pipe was not found: put it on PATH or set MESHLESS_PIPE"),
    )
