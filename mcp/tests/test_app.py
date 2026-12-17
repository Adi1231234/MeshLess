import asyncio

import pytest
from mcp.server.mcpserver.exceptions import ToolError

from meshless_mcp.app import tool


@tool
async def _unreachable() -> str:
    raise ConnectionError("could not reach pc-1")


@tool
async def _buggy() -> str:
    return {}["missing"]


def test_an_expected_failure_reaches_the_model_with_its_message():
    with pytest.raises(ToolError, match="could not reach pc-1"):
        asyncio.run(_unreachable())


def test_a_bug_stays_what_it_is():
    with pytest.raises(KeyError):
        asyncio.run(_buggy())
