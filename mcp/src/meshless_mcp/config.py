"""Where the hub is and what this operator signs in with, from the environment.

MESHLESS_HUB    the hub URL (required)
MESHLESS_TOKEN  the client token; without it, the file MESHLESS_TOKEN_FILE
                (default ~/.MeshLess/client-token) is read
MESHLESS_KEY    the SSH private key (default ~/.MeshLess/id_ed25519)
MESHLESS_PIPE   the MeshLess-pipe program (default: found on PATH)
"""

import os
import shutil
from dataclasses import dataclass
from functools import cache
from pathlib import Path

HOME = Path.home() / ".MeshLess"
SSH_USER = "MeshLess"  # any name works: the SSH server inside MeshLess-pipe checks only the key


@dataclass(frozen=True)
class Config:
    hub: str
    token: str
    key: Path
    pipe: str


def _token() -> str:
    if token := os.environ.get("MESHLESS_TOKEN"):
        return token
    return Path(os.environ.get("MESHLESS_TOKEN_FILE", HOME / "client-token")).read_text().strip()


@cache
def config() -> Config:
    pipe = os.environ.get("MESHLESS_PIPE") or shutil.which("MeshLess-pipe")
    if not pipe:
        raise RuntimeError("MeshLess-pipe was not found: put it on PATH or set MESHLESS_PIPE")
    return Config(
        hub=os.environ["MESHLESS_HUB"].rstrip("/"),
        token=_token(),
        key=Path(os.environ.get("MESHLESS_KEY", HOME / "id_ed25519")),
        pipe=pipe,
    )
