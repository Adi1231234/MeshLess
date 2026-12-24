"""Reading a key's line, next to what asyncssh makes of the same key."""

import argparse
import base64

import asyncssh
import pytest
from public_key import blob, fingerprint, named, shown


def key(name: str, comment: str = "", kind: str = "ssh-ed25519") -> str:
    """A line with a key that is `name`; it opens nothing."""
    packed = len(kind).to_bytes(4, "big") + kind.encode() + name.encode()
    return f"{kind} {base64.b64encode(packed).decode()} {comment}".strip()


@pytest.mark.parametrize("kind", ["ssh-ed25519", "ecdsa-sha2-nistp256", "ssh-rsa"])
def test_a_fingerprint_is_the_usual_one_whatever_stands_around_the_key(kind):
    made = asyncssh.generate_private_key(kind)
    line = made.export_public_key().decode().strip()
    for form in line, f"{line} a comment", f'restrict,command="a b" {line} x', line + "\r\n":
        assert fingerprint(form) == made.get_fingerprint()
        assert blob(form) == line.split()[1]


def test_a_line_is_shown_with_its_comment_and_one_that_is_no_key_as_it_is():
    line = key("k", "the blue one", "sk-ssh-ed25519@openssh.com")
    assert shown(f"no-pty {line}") == f"{fingerprint(line)} sk-ssh-ed25519@openssh.com (the blue one)"
    for broken in "nonsense", "ssh-ed25519 AAAAB", "":
        assert (blob(broken) == "" or fingerprint(broken) == "") and "is no key" in shown(broken)


def test_a_key_is_named_by_its_fingerprint_or_its_file(tmp_path):
    line, file = key("k", "c"), tmp_path / "k.pub"
    file.write_text(line + "\n")
    assert named(fingerprint(line)) == named(str(file)) == fingerprint(line)
    file.write_text("no key")
    for wrong in str(file), fingerprint(line)[:-1], str(tmp_path / "none.pub"):
        with pytest.raises(argparse.ArgumentTypeError):
            named(wrong)
