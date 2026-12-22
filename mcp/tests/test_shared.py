"""The server shared by every client, over real HTTP: who may connect, whose call stops when a
client cancels or goes, and that new code ends it only between calls."""

import asyncio

import httpx2
import pytest
from mcp.client.client import Client
from shared_server import message, old_client, serving, work
from starlette.responses import Response

from meshless_mcp.shared.calls import Calls


@pytest.mark.parametrize("mode", ["auto", "legacy"])
def test_a_cancelled_call_stops_and_another_clients_goes_on(mode, tmp_path):
    async def test(shared):
        async with Client(shared.url, mode=mode) as one, Client(shared.url, mode=mode) as two:
            given_up = asyncio.create_task(one.call_tool("work", {"name": "one"}))
            kept = asyncio.create_task(two.call_tool("work", {"name": "two"}))
            await shared.until(lambda: shared.calls == {"one": "running", "two": "running"})
            given_up.cancel()
            await shared.until(lambda: shared.calls["one"] == "stopped")
            shared.may_end.set()
            assert (await kept).content[0].text == "two"
    serving(test, tmp_path)


def test_a_call_stops_when_a_client_of_the_older_protocol_goes(tmp_path):
    async def test(shared):
        async with old_client(shared) as two:
            kept = asyncio.create_task(two.post(shared.url, json=work("two")))
            async with old_client(shared) as one:
                gone = asyncio.create_task(one.post(shared.url, json=work("one")))
                await shared.until(lambda: shared.calls == {"one": "running", "two": "running"})
                gone.cancel()
            await shared.until(lambda: shared.calls["one"] == "stopped")
            shared.may_end.set()
            assert '"text":"two"' in (await kept).text
    serving(test, tmp_path)


@pytest.mark.parametrize(("header", "status"), [
    ({"Host": "rebound.example"}, 421),
    ({"Host": "127.0.0.1:1"}, 421),
    ({"Origin": "https://page.example"}, 403),
    ({"Origin": "http://127.0.0.1:5173"}, 403),
    ({"Origin": "null"}, 403),
])
def test_a_web_page_is_refused(header, status, tmp_path):
    async def test(shared):
        async with httpx2.AsyncClient(headers=header) as http:
            assert (await http.post(shared.url, json=work("page"))).status_code == status
            assert (await http.get(shared.url)).status_code == status
        assert not shared.calls
    serving(test, tmp_path)


def test_new_code_ends_the_server_after_the_running_call_but_not_for_a_listening_client(tmp_path):
    async def test(shared):
        async with old_client(shared) as http, http.stream("GET", shared.url):
            call = asyncio.create_task(http.post(shared.url, json=work("one")))
            await shared.until(lambda: shared.calls == {"one": "running"})
            (shared.folder / "a.py").touch()
            await asyncio.sleep(0.5)  # an idle server ends well within it
            assert not shared.server.should_exit
            shared.may_end.set()
            assert '"text":"one"' in (await call).text
            await shared.until(shared.served.done)
    serving(test, tmp_path)


def test_new_code_ends_the_server_at_once_when_no_call_is_running(tmp_path):
    async def test(shared):
        (shared.folder / "a.py").touch()
        await shared.until(shared.served.done)
    serving(test, tmp_path)


def test_a_call_that_comes_as_the_server_ends_is_refused_before_it_runs():
    async def test():
        calls = Calls(Response("it ran"))
        calls.closed = True
        async with httpx2.AsyncClient(transport=httpx2.ASGITransport(calls), base_url="http://shared") as http:
            assert (await http.post("/mcp", json=work("late"))).status_code == 503
            assert (await http.post("/mcp", json=message("tools/list", 1))).text == "it ran"
    asyncio.run(test())
