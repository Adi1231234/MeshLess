"""How one file of SMART_BYTES or more moved, as a transfer's reply tells it (up.py, down.py)."""

UNCHANGED = "already there, unchanged"


def told(size: int, sent: int, at: int, packed: bool) -> str:
    """A file of `size` bytes that crossed as `sent` bytes, packed or not, from byte `at` on."""
    notes = [f"packed to {sent:,}"] if packed else []
    if at:
        notes.append(f"went on from byte {at:,} of a cut try")
    return f"{size:,} bytes" + "".join(f", {note}" for note in notes)


def folder(each: list[str]) -> str:
    """A folder whose files went as `each` tells."""
    same = each.count(UNCHANGED)
    return f"a folder, {len(each)} files" + (f", {same} of them {UNCHANGED}" if same else "")
