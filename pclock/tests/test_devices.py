"""Which PC a device is (devices.py)."""

import pytest

from pc_lock import Target, pc_key, target_of

pytestmark = pytest.mark.anyio


class Pc:
    def __init__(self, guid):
        self.guid, self.asked = guid, 0

    async def ask(self):
        self.asked += 1
        return self.guid


async def test_a_pc_is_asked_once_and_is_the_same_pc_to_both_systems():
    one, other = Pc("0A1B-2C\r\n"), Pc(" 0a1b-2c")
    for _ in range(2):
        assert await target_of("one", "device", "till", one.ask) == Target("0a1b-2c", "till")
    assert await target_of("other", "node", "TILL-1", other.ask) == Target("0a1b-2c", "TILL-1")
    assert (one.asked, other.asked) == (1, 1)


async def test_a_pc_without_an_id_is_refused_and_asked_again():
    """As a key, an empty one would make a single PC of all that have none."""
    silent = Pc("\r\n")
    for asked in (1, 2):
        with pytest.raises(ConnectionError, match="till did not say which Windows installation it is"):
            await target_of("one", "device", "till", silent.ask)
        assert silent.asked == asked
    assert await pc_key("one", "device") is None
