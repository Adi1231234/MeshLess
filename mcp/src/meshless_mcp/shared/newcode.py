"""Whether this package's files changed since this process read them."""

from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from watchdog.events import EventsLostEvent, FileSystemEvent, PatternMatchingEventHandler
from watchdog.observers import Observer

from .. import STARTED

PACKAGE = Path(__file__).parents[1]
SOURCES = ("**/*.py", "**/*.ps1")  # the PowerShell that runs on the PCs is read once too (remote/)


class NewCode(PatternMatchingEventHandler):
    """`here` turns true once a source file under `folder` is newer than `since`."""

    def __init__(self, folder: Path = PACKAGE, since: float = STARTED):
        super().__init__(patterns=list(SOURCES), ignore_directories=True)
        self._folder = folder
        self._since = since
        self.here = False

    def on_any_event(self, _: FileSystemEvent) -> None:
        self._look()

    def on_events_lost(self, _: EventsLostEvent) -> None:
        """More changed at once than Windows keeps the names of, as a large checkout may."""
        self._look()

    def _look(self) -> None:
        """Compares the times: Windows also reports a file that was only read."""
        self.here = self.here or any(_changed(file) > self._since
                                     for kind in SOURCES for file in self._folder.glob(kind))

    @contextmanager
    def watched(self) -> Iterator[None]:
        observer = Observer()
        observer.schedule(self, str(self._folder), recursive=True)
        observer.start()
        try:
            self._look()  # what changed before the watch began
            yield
        finally:
            observer.stop()
            observer.join()


def _changed(file: Path) -> float:
    try:
        return file.stat().st_mtime
    except FileNotFoundError:  # being replaced this moment: the new file is reported too
        return 0
