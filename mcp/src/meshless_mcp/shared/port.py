"""The port that makes this server a shared one."""

import os

VARIABLE = "MCP_HTTP_PORT"
_PORTS = range(1, 65536)


def port() -> int | None:
    """The port to serve every client on, or None to serve the one on stdio. A value that is no
    port is an error, not stdio: whoever set it waits for that port."""
    value = os.environ.get(VARIABLE, "").strip()
    if not value:
        return None
    if not value.isdecimal() or int(value) not in _PORTS:
        raise SystemExit(f"{VARIABLE}={value!r} is not a port (1 to 65535)")
    return int(value)
