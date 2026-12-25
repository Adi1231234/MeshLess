"""What a call leaves when it ends in another way than its command did, and what is known of a PC."""

import asyncio

import pytest
from processes import Call, joined, pc, rows
from servers import leaves

from pc_lock import Refused, hold, in_use, look, pc_key, remember, using

pytestmark = pytest.mark.anyio


@pytest.mark.parametrize(("ref", "stays"), [("a", ["run"]), (None, [])])
async def test_a_cancelled_call_counts_as_running_until_its_pc_says_otherwise(ref, stays):
    call = Call("a", "alone", ref=ref)
    await call.begins()
    call.task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await call.task
    assert [row["kind"] for row in rows()] == stays


async def test_a_lost_connection_leaves_a_run():
    with pytest.raises(ConnectionError):
        async with using("test", [pc("a", "a", "till")], "alone", "it") as turns, turns["a"] as turn:
            raise ConnectionError
    assert turn.note()["running"].startswith("till did not say that this ended. It counts as running as r1")


async def test_calls_that_never_began_leave_the_line():
    busy = Call("b", "alone")
    await busy.begins()
    async with using("test", [pc("a"), pc("b")], "shared", "it"):
        assert len(rows()) == 3
    await joined(1)
    await busy.done()


async def test_a_turn_given_as_the_call_joined_is_not_read_again(monkeypatch):
    monkeypatch.setattr(look, "ahead", None)
    async with using("test", [pc("a"), pc("b")], "alone", "it") as turns, turns["a"] as turn:
        turn.over()
    async with hold("test", [pc("a"), pc("b")], "it"):
        pass


async def test_a_server_meant_to_stay_holds_nothing():
    async with using("test", [pc("a", "a")], "alone", "it", background="stays_on") as turns, turns["a"] as turn:
        turn.goes_on("log.txt")
    assert rows() == []
    assert turn.note()["running"] is None


async def test_a_wrong_question_is_refused():
    for targets, background, answer in [([], None, "no PC was given"), ([pc("a")], "forever", "background is")]:
        with pytest.raises(Refused, match=answer):
            async with using("test", targets, "alone", "it", background=background):
                pass
    assert rows() == []


async def test_a_pc_is_known_by_the_devices_of_both_systems():
    assert await pc_key("one", "device") is None
    await remember("one", "device", "a", "till")
    await remember("one", "device", "a", "till")
    await remember("other", "node", "a", "TILL-1")
    assert await pc_key("other", "node") == "a"
    assert await in_use("one") == {}
    run = await leaves("a", name="till")
    used = f"shared, 0 min, {run}: it, left setup.exe (12)"
    assert await in_use("one") == {"device": used}
    assert await in_use("other") == {"node": used}


@pytest.mark.parametrize(("background", "stopped"), [(None, True), ("until_done", False)])
async def test_what_a_command_left_says_if_it_ends_with_the_chat(background, stopped):
    async with using("test", [pc("a", "a")], "alone", "it", background=background) as turns, turns["a"] as turn:
        turn.over(left=["setup.exe (12)"])
    assert ("stopped if your chat closes" in turn.note()["running"]) == stopped
