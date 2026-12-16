"""Entry point: register every tool, then serve over stdio."""

from . import tools  # noqa: F401  importing registers the tools
from .app import mcp


def main() -> None:
    mcp.run()
