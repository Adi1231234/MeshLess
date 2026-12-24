"""Which computer a PC is, also where no key of this computer signs in yet."""

import asyncio

import machine
import pytest

GUID = "0a1b2c3d-0000-4000-8000-0123456789ab"


def asked(monkeypatch, shown: bytes, signs_in: bool = False) -> tuple[list, list]:
    """The targets of pc-1, whose terminal shows `shown`, and what was kept about it."""
    kept = []

    async def targets_of(devices):
        if not (signs_in or kept):
            raise ConnectionError("Permission denied")
        return [f"target of {d}" for d in devices]

    async def typed(_device, line):
        assert line == machine.MACHINE
        return shown

    async def remember(*what):
        kept.append(what)

    for name, fake in {"targets_of": targets_of, "typed": typed, "remember": remember}.items():
        monkeypatch.setattr(machine, name, fake)
    return asyncio.run(machine.targets(["pc-1"])), kept


def test_a_pc_that_lets_no_key_in_is_known_by_what_its_terminal_shows(monkeypatch):
    found, kept = asked(monkeypatch, f"PS> the line\r\n{GUID}\r\nMeshLess-typed".encode())
    assert found == ["target of pc-1"]
    assert kept == [("meshless", "pc-1", GUID, "pc-1")]


def test_the_terminal_is_not_used_where_a_key_signs_in(monkeypatch):
    assert asked(monkeypatch, b"", signs_in=True) == (["target of pc-1"], [])


def test_a_terminal_that_shows_no_id_leaves_the_first_error(monkeypatch):
    with pytest.raises(ConnectionError, match="Permission denied"):
        asked(monkeypatch, b"access denied\r\nMeshLess-typed")
