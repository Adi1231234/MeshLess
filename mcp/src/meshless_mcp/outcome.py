"""Reading the replies of `run` (run.py): did a command work, and a short sentence for many PCs."""

from .run import Reply


def succeeded(reply: Reply) -> bool:
    """Whether the command finished in time with exit code 0."""
    return reply["complete"] and reply["exit_code"] == 0


def summary(replies: dict[str, Reply], done: str, not_done: str) -> str:
    """`done` with the PCs where the command succeeded, then `not_done` with why it did not elsewhere."""
    worked = [device for device, reply in replies.items() if succeeded(reply)]
    failed = {device: reply["result"].strip() for device, reply in replies.items() if not succeeded(reply)}
    return f"{done} {worked}" + (f"; {not_done}: {failed}" if failed else "")
