"""The arguments several tools share: what a call says of its turn on a PC (pc_lock)."""

from typing import Annotated, Literal

from pydantic import Field

# Empty for a client whose tool list is older than the argument, so that pc_lock tells it what to pass;
# the list itself says it is required (app.py).
Lock = Annotated[str, Field(description=(
    '"shared": others may use the PC at the same time. "alone": wait until nobody else uses the PC and keep '
    "others out meanwhile, when your result would be wrong or others would be hurt (timing, installing, "
    'restarting, killing programs). Or the id of a hold or run of yours ("h12"): run inside it, at once.'))]
LockAlone = Annotated[str, Field(description='"alone", as this always needs the PC to itself, or the id of a hold.')]
Background = Annotated[Literal["until_done", "with_me", "stays_on"] | None, Field(description=(
    'Start the command and return at once with its run id ("r15") and log; timeout_seconds does not apply. '
    '"until_done": it goes on even if your chat closes. "with_me": it is stopped when you are stopped or your '
    'chat closes. "stays_on": a server meant to stay, which nobody waits for.'))]
