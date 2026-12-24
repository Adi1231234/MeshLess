"""Reading a PC's keys, against a server here that answers as SFTP does."""

import json
import struct

import pc_keys
import pytest
from stand_in import against


def text(value: bytes) -> bytes:
    return struct.pack(">I", len(value)) + value


def read_from(monkeypatch, *answers: tuple[int, bytes]) -> tuple[list[str], list[tuple[int, bytes]]]:
    """The keys read from a PC that gives `answers`, one for each request, and the requests."""
    asked = []

    async def serve(reader, writer):
        for kind, body in answers:
            size, request = struct.unpack(">IB", await reader.readexactly(5))
            asked.append((request, await reader.readexactly(size - 1)))
            writer.write(struct.pack(">IB", len(body) + 1, kind) + body)
        writer.close()

    return against(monkeypatch, "files", serve, lambda: pc_keys.admin_keys("pc-1")), asked


@pytest.mark.parametrize(("config", "keys"), [({"admin_keys": ["a b c", "d"]}, ["a b c", "d"]), ({"hub": "h"}, [])])
def test_the_keys_are_those_of_the_config(monkeypatch, config, keys):
    got, asked = read_from(monkeypatch, (2, struct.pack(">I", 3)), (102, struct.pack(">I", 1) + text(b"h")),
                           (103, struct.pack(">I", 1) + text(json.dumps(config).encode())),
                           (101, struct.pack(">II", 1, 0) + text(b"") + text(b"")))
    assert got == keys
    assert asked == [(1, struct.pack(">I", 3)),
                     (3, struct.pack(">I", 1) + text(pc_keys.CONFIG) + struct.pack(">II", 1, 0)),
                     (5, struct.pack(">I", 1) + text(b"h") + struct.pack(">QI", 0, 32768)),
                     (4, struct.pack(">I", 1) + text(b"h"))]


def test_a_file_that_does_not_open_and_a_pc_that_hangs_up_are_errors(monkeypatch):
    version = (2, struct.pack(">I", 3))
    with pytest.raises(ConnectionError, match=r"could not be read.*no such file"):
        read_from(monkeypatch, version, (101, struct.pack(">II", 1, 2) + text(b"no such file") + text(b"")))
    with pytest.raises(ConnectionError, match="could not be read"):
        read_from(monkeypatch, version)
