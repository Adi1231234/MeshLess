"""Reading the replies of `run` (run.py): did a command work, and a short sentence for many PCs."""

from .run import Reply


def succeeded(reply: Reply) -> bool:
    """Whether the command finished in time with exit code 0."""
    return reply["complete"] and reply["exit_code"] == 0


def summary(replies: dict[str, Reply], done: str, not_done: str) -> str:
    """`done` with the PCs where the command succeeded, then `not_done` with why it did not elsewhere,
    as plain text: "shown on pc-1, pc-2; not shown on pc-3 (denied)"."""
    worked = [device for device, reply in replies.items() if succeeded(reply)]
    failed = [f"{device} ({' '.join(reply['result'].split()) or 'no reason given'})"
              for device, reply in replies.items() if not succeeded(reply)]
    parts = [f"{done} {', '.join(worked)}"] if worked else []
    parts += [f"{not_done} on {', '.join(failed)}"] if failed else []
    return "; ".join(parts) or "no PCs given"
