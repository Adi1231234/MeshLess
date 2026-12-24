"""The four tools both servers have, and who calls (needs mcp, the extra "server")."""

import asyncio
import time
from collections.abc import Awaitable, Callable, Sequence
from typing import Annotated, Any

from mcp.server.mcpserver import Context
from pydantic import Field

from . import ending, texts
from .asking import Target
from .caller import Caller, chat_of
from .cancel import surely
from .use import take
from .wait import until_over

STOP_S = 25  # how long stop_run waits for the PC's word

Run = Annotated[str, Field(description='A run id, such as "r15".')]


def caller_of(ctx: Context) -> Caller:
    """What a tool call says about the chat it comes from."""
    began = time.monotonic()
    call = ctx.request_context

    async def tell(text: str) -> None:
        await ctx.report_progress(time.monotonic() - began, message=text)

    return Caller(
        tool_use_id=(call.meta or {}).get("claudecode/toolUseId"),
        port=call.request.client.port if call.request else None,
        tell=tell,
    )


def add_tools(
    tool: Callable[[Callable[..., Awaitable[Any]]], object],
    system: str,
    targets_of: Callable[[list[str]], Awaitable[Sequence[Target]]],
) -> None:
    """`tool` registers a function as a tool of the server. `targets_of` finds devices by their ids."""

    async def hold(
        devices: Annotated[list[str], Field(description="Every device the work needs: a hold cannot be extended.")],
        why: Annotated[str, Field(description="What for, in a few words. Other agents see it while they wait.")],
        ctx: Context,
    ) -> dict[str, str]:
        """Keep PCs to yourself for a series of calls. Waits until all of them are free, then returns an
        id to pass as `lock` to each call. Others wait for you, so release it as soon as you can."""
        what, agent_known = await take(system, await targets_of(devices), why, caller_of(ctx))
        return {"hold": what, "ends": texts.HOLD_ENDS if agent_known else texts.HOLD_ENDS_WITH_CHAT}

    async def release(
        id: Annotated[str, Field(description='A hold ("h12"), or a run ("r15") that is meant to stay on.')],
        ctx: Context,
    ) -> str:
        """End a hold. Given a run, stop counting it: it goes on, but its PC is free for others."""
        await surely(ending.release, id, await asyncio.to_thread(chat_of, caller_of(ctx)))
        return f"{id} is released."

    async def wait_run(run: Run, ctx: Context) -> dict[str, object]:
        """Wait until a run ended. Returns its exit code and the end of its log."""
        return await _over(run, caller_of(ctx))

    async def stop_run(run: Run, ctx: Context) -> dict[str, object]:
        """Stop a run with everything it started."""
        caller = caller_of(ctx)
        pc = await surely(ending.stop, run, await asyncio.to_thread(chat_of, caller))
        try:
            async with asyncio.timeout(STOP_S):
                return await _over(run, caller)
        except TimeoutError:
            return {"run": run, "ended": texts.stopping(run, pc)}

    for function in (hold, release, wait_run, stop_run):
        tool(function)


async def _over(run: str, caller: Caller) -> dict[str, object]:
    ended = await until_over(run, caller.tell)
    return {"run": run, "ended": ended["how"], "exit_code": ended["code"], "log": ended["log"]}
