"""The arguments with which a tool call says how it uses a PC, and the server that lists them (needs
mcp, the extra "server")."""

from typing import Annotated, Any, Literal

from mcp.server import MCPServer
from mcp.types import Tool
from pydantic import Field

# A tool gives it "" as default: a client whose tool list is older than the argument is then told by
# `check` what to pass. The list itself says that it is required (LockServer).
Lock = Annotated[
    str,
    Field(
        description='"shared": others may use the PC at the same time. "alone": wait until nobody else uses the PC '
        "and keep others out meanwhile, when your result would be wrong or others would be hurt (timing, installing, "
        'restarting, killing programs). Or the id of a hold or run of yours ("h12"): run inside it, at once.'
    ),
]
LockAlone = Annotated[str, Field(description='"alone", as this always needs the PC to itself, or the id of a hold.')]
Background = Annotated[
    Literal["until_done", "with_me", "stays_on"] | None,
    Field(
        description='Start the command and return at once with its run id ("r15") and log; timeout_seconds does not '
        'apply. "until_done": it goes on even if your chat closes. "with_me": it is stopped when you are stopped or '
        'your chat closes. "stays_on": a server meant to stay, which nobody waits for.'
    ),
]


class LockServer(MCPServer):
    """Lists `lock` as required, though a call without it is let through."""

    async def list_tools(self) -> list[Tool]:
        listed = await super().list_tools()
        for tool in listed:
            if "lock" in tool.input_schema["properties"]:
                tool.input_schema = _requiring_lock(tool.input_schema)
        return listed


def _requiring_lock(schema: dict[str, Any]) -> dict[str, Any]:
    lock = {key: value for key, value in schema["properties"]["lock"].items() if key != "default"}
    return schema | {
        "properties": schema["properties"] | {"lock": lock},
        "required": [*schema.get("required", []), "lock"],
    }
