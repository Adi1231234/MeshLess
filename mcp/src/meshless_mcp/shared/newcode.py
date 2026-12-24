"""Tells when the files of this package, or of pc_lock, changed since this process read them."""

from collections.abc import Callable, Iterable, Iterator
from contextlib import contextmanager
from pathlib import Path

import pc_lock
from watchdog.events import EventsLostEvent, FileSystemEvent, PatternMatchingEventHandler
from watchdog.observers import Observer

from .. import STARTED

PACKAGE = Path(__file__).parents[1]
LOCK = Path(pc_lock.__file__).parent
SOURCES = ("**/*.py", "**/*.ps1")  # the PowerShell that runs on the PCs is read once too (remote/)


class NewCode(PatternMatchingEventHandler):
    """While `watched`, calls `found` when a source file under `folders` is newer than `since`."""

    def __init__(self, folders: Iterable[Path] = (PACKAGE, LOCK), since: float = STARTED):
        super().__init__(patterns=list(SOURCES), ignore_directories=True)
        self._folders = list(folders)
        self._since = since
        self._found: Callable[[], object] = lambda: None

    def on_any_event(self, _: FileSystemEvent) -> None:
        self._look()

    def on_events_lost(self, _: EventsLostEvent) -> None:
        """More changed at once than Windows keeps the names of, as a large checkout may."""
        self._look()

    def _look(self) -> None:
        """Compares the times: Windows also reports a file that was only read."""
        if any(_changed(file) > self._since
               for folder in self._folders for kind in SOURCES for file in folder.glob(kind)):
            self._found()

    @contextmanager
    def watched(self, found: Callable[[], object]) -> Iterator[None]:
        """`found` may be called more than once, and on another thread."""
        self._found = found
        observer = Observer()
        for folder in self._folders:
            observer.schedule(self, str(folder), recursive=True)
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
