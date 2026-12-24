"""The exit code a reply carries: all 32 bits from the runner's line, since SSH keeps 8 (command.py)."""

import asyncio

import pytest

from meshless_mcp import command


@pytest.mark.parametrize(("status", "errors", "code"), [
    (44, "MeshLess-exit 300\r\n", 300),
    (255, "MeshLess-exit -1\r\n", -1),
    (5, "MeshLess-exit -1073741819\r\n", -1073741819),
    (0, "MeshLess-exit 0\r\n", 0),
])
def test_the_runner_line_gives_the_code_past_8_bits(status, errors, code):
    assert command._exit_code(status, errors) == (code, "")


def test_without_the_runner_line_the_status_is_the_code():
    refused = "MeshLess: cannot run as the signed-in user: nobody is signed in\n"
    assert command._exit_code(127, refused) == (127, refused)


def test_a_line_that_disagrees_with_the_status_is_not_taken():
    assert command._exit_code(1, "MeshLess-exit 300\r\n")[0] == 1


def test_the_runner_failure_stays_once_its_line_is_taken_out():
    assert command._exit_code(1, "runner broke\r\nMeshLess-exit 1\r\n") == (1, "runner broke\r\n")


def test_a_device_named_twice_is_asked_once():
    asked = []

    async def one(device):
        asked.append(device)
        return command.failed("")
    replies = asyncio.run(command.on_each(["pc-1", "pc-2", "pc-1"], one))
    assert asked == list(replies) == ["pc-1", "pc-2"]
