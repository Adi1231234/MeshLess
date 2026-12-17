"""A file opened on the fake PC (fake_sftp.py)."""

import asyncio

import asyncssh


class FakeFile:
    """A file opened on the fake PC, as pump.py and replace.py use it. A write or close is recorded
    when sent and when answered; the one named by the session's `failing` answers with an error."""

    def __init__(self, sftp, path: str):  # sftp: the FakeSFTP it was opened on
        self.sftp, self.path = sftp, path

    def __await__(self):  # asyncssh's open is awaited, or entered as a context
        return asyncio.sleep(0, self).__await__()

    async def _answer(self, request: str) -> None:
        self.sftp.calls.append((request, self.path))
        await asyncio.sleep(0)  # the round trip
        self.sftp.calls.append((f"{request} answered", self.path))
        if request == self.sftp.failing:
            raise asyncssh.SFTPFailure(f"{request} failed")

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        return False

    def _reach(self, offset: int, size: int) -> None:
        if self.sftp.lose_at is not None and offset >= self.sftp.lose_at:
            raise asyncssh.ConnectionLost("cut")
        self.sftp.moved += size

    async def write(self, data: bytes, offset: int) -> None:
        self._reach(offset, len(data))
        old = self.sftp.files[self.path].ljust(offset, b"\0")
        self.sftp.files[self.path] = old[:offset] + data + old[offset + len(data):]
        await self._answer("write")

    async def close(self) -> None:
        await self._answer("close")

    async def read(self, size: int, offset: int) -> bytes:
        self._reach(offset, size)
        return self.sftp.files[self.path][offset:offset + size]

    async def truncate(self, size: int) -> None:
        self.sftp.files[self.path] = self.sftp.files[self.path][:size].ljust(size, b"\0")
