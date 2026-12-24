"""Windows' own ways to wait: named events that wake another process, and process handles and changed files."""

import asyncio
import sys
import threading
import zlib
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path

import psutil

from . import store

if sys.platform == "win32":
    import pywintypes
    import win32api
    import win32con
    import win32event
    import win32security

    Error = pywintypes.error
else:
    Error = OSError

# Any signed-in user's process may wait on and set them, so that an elevated one and a normal one
# can wake each other.
_ACCESS = "D:(A;;GA;;;AU)"
_NO_SUCH_EVENT = 2
_NO_SUCH_PROCESS = 87


def _name(key: str) -> str:
    """Per lock file, so that the tests' events are not the real ones."""
    return f"Global\\pc-lock-{zlib.crc32(str(store.path()).lower().encode()):08x}-{key}"


@contextmanager
def event(key: str | None = None, stays_set: bool = False) -> Iterator["pywintypes.HANDLE"]:
    """The event `key`, or one without a name. It wakes one waiter once, or all if `stays_set`."""
    handle = win32event.CreateEvent(_for_all(), stays_set, False, key and _name(key))
    try:
        yield handle
    finally:
        handle.Close()


def _for_all() -> "win32security.SECURITY_ATTRIBUTES":
    security = win32security.SECURITY_ATTRIBUTES()
    security.SECURITY_DESCRIPTOR = win32security.ConvertStringSecurityDescriptorToSecurityDescriptor(
        _ACCESS, win32security.SDDL_REVISION_1
    )
    return security


@asynccontextmanager
async def only_one(key: str) -> AsyncIterator[None]:
    """Waits until nobody else, in any process, is inside `key`. Windows lets the next one in as soon
    as the one inside leaves, or its process dies."""
    loop, inside = asyncio.get_running_loop(), asyncio.Event()
    mutex = win32event.CreateMutex(_for_all(), False, _name(f"{key}-one"))

    def have() -> None:  # a mutex belongs to a thread
        if win32event.WaitForMultipleObjects([leave, mutex], False, win32event.INFINITE) != win32event.WAIT_OBJECT_0:
            loop.call_soon_threadsafe(inside.set)
            win32event.WaitForSingleObject(leave, win32event.INFINITE)
            win32event.ReleaseMutex(mutex)

    with event(stays_set=True) as leave:
        thread = threading.Thread(target=have, daemon=True)
        thread.start()
        try:
            await inside.wait()
            yield
        finally:
            win32event.SetEvent(leave)
            thread.join()
            mutex.Close()


def signal(key: str) -> None:
    """Wakes who waits on `key`. An event nobody waits on does not exist."""
    try:
        handle = win32event.OpenEvent(win32event.EVENT_MODIFY_STATE, False, _name(key))
    except pywintypes.error as error:
        if error.winerror != _NO_SUCH_EVENT:
            raise
    else:
        win32event.SetEvent(handle)
        handle.Close()


@contextmanager
def running(pid: int, born: float) -> Iterator["pywintypes.HANDLE | None"]:
    """A handle that is set when this very process ends; None if it already did."""
    try:
        handle = win32api.OpenProcess(win32con.SYNCHRONIZE, False, pid)
    except pywintypes.error as error:
        if error.winerror != _NO_SUCH_PROCESS:
            raise
        yield None
        return
    try:
        # While the handle is open the pid is not given to another process.
        yield handle if _born(pid) == born and not is_set(handle) else None
    finally:
        handle.Close()


def _born(pid: int) -> float | None:
    try:
        return psutil.Process(pid).create_time()
    except psutil.NoSuchProcess:
        return None


@contextmanager
def changes(folder: Path, deep: bool) -> Iterator[Callable[..., Awaitable[None]]]:
    """Gives a function that returns once a file in `folder` changed since the last time, or once
    one of its handles is set. `deep`: also in the folders below it."""
    which = win32con.FILE_NOTIFY_CHANGE_FILE_NAME | win32con.FILE_NOTIFY_CHANGE_SIZE
    handle = win32api.FindFirstChangeNotification(str(folder), deep, which)

    async def changed(*others: "pywintypes.HANDLE") -> None:
        await any_set(handle, *others)
        if is_set(handle):
            win32api.FindNextChangeNotification(handle)

    try:
        yield changed
    finally:
        win32api.FindCloseChangeNotification(handle)


def is_set(handle: "pywintypes.HANDLE") -> bool:
    return win32event.WaitForSingleObject(handle, 0) == win32event.WAIT_OBJECT_0


async def any_set(*handles: "pywintypes.HANDLE") -> None:
    """Returns when one of them is set (at most 63). The event loop goes on meanwhile."""
    loop = asyncio.get_running_loop()
    woken = asyncio.Event()
    stop = win32event.CreateEvent(None, True, False, None)

    def wait() -> None:
        win32event.WaitForMultipleObjects([stop, *handles], False, win32event.INFINITE)
        loop.call_soon_threadsafe(woken.set)

    thread = threading.Thread(target=wait, daemon=True)
    thread.start()
    try:
        await woken.wait()
    finally:
        win32event.SetEvent(stop)
        thread.join()  # the caller closes the handles next
        stop.Close()
