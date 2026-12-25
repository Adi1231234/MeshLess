"""For the tests: a PowerShell on a PC, as asyncssh hands it out."""

import asyncio


class FakeStream:
    """Hands out `chunks`, then ends the way the channel ended: with `error`, or at EOF."""

    def __init__(self, chunks: list[str], error: Exception | None = None):
        self._chunks = list(chunks)
        self._error = error

    async def read(self, _size: int) -> str:
        if self._chunks:
            return self._chunks.pop(0)
        if self._error:
            raise self._error
        return ""


class FakeStdin:
    def __init__(self):
        self.closed = False
        self.written: list[str] = []

    def write(self, data: str) -> None:
        self.written.append(data)

    def write_eof(self) -> None:
        self.closed = True


class FakeProcess:
    """A command that ends at once, or with `forever` never ends until its channel is closed."""

    def __init__(self, chunks: list[str], exit_status: int | None, error: Exception | None = None,
                 forever: bool = False, errors: tuple[str, ...] = ()):
        self.stdin = FakeStdin()
        self.stdout = FakeStream(chunks, error)
        self.stderr = FakeStream(list(errors), error)
        self.exit_status = exit_status
        self.channel_closed = False
        self._forever = forever

    async def wait_closed(self) -> None:
        if self._forever:
            await asyncio.Event().wait()

    def is_closing(self) -> bool:
        return self.channel_closed

    def close(self) -> None:
        self.channel_closed = True
