"""SSH public keys as a PC's config lists them: one authorized_keys line each, with options, type,
key and comment. Two lines are the same key when their `blob` is."""

import argparse
import base64
import hashlib
import pathlib
import re

# A key of any type begins with the length of the type's name in four bytes: "AAAA".
_LINE = re.compile(r"(?:^|\s)(?P<type>\S+)\s+(?P<blob>AAAA[A-Za-z0-9+/]+={0,2})(?:\s+(?P<comment>.*))?$")


def blob(line: str) -> str:
    """The key itself, in base64; empty when `line` holds none."""
    return found["blob"] if (found := _LINE.search(line.strip())) else ""


def fingerprint(line: str) -> str:
    """As `ssh-keygen -l` shows it; empty when `line` holds no key."""
    if not (key := blob(line)):
        return ""
    try:
        digest = hashlib.sha256(base64.b64decode(key, validate=True)).digest()
    except ValueError:  # its length is not one that base64 has
        return ""
    return "SHA256:" + base64.b64encode(digest).decode("ascii").rstrip("=")


def shown(line: str) -> str:
    """For a person: the fingerprint, the type and the comment."""
    if not (mark := fingerprint(line)):
        return f"{line!r}, which is no key and lets nobody in"
    found = _LINE.search(line.strip())
    return f"{mark} {found['type']} ({found['comment'] or 'no comment'})"


def named(text: str) -> str:
    """The fingerprint that `text` gives, itself or as a .pub file (a type for argparse)."""
    if re.fullmatch(r"SHA256:[A-Za-z0-9+/]{43}", text):
        return text
    try:
        line = pathlib.Path(text).expanduser().read_text(encoding="utf-8")
    except (OSError, ValueError) as error:
        raise argparse.ArgumentTypeError(f"neither a whole SHA256:... fingerprint nor a file: {error}") from error
    if not (mark := fingerprint(line)):
        raise argparse.ArgumentTypeError(f"{text} holds no public key")
    return mark
