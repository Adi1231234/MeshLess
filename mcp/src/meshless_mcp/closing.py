"""Everything this process keeps open to PCs, ended before its event loop closes."""

from . import control, link, spare


async def close_all() -> None:
    await spare.close_all()
    await link.close_all()
    await control.close_all()
