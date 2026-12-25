"""Has a tag's program signed and publishes its release (see README.md)."""

import argparse
import json
import os
import pathlib
import re
import subprocess
import tempfile

INSTALL = pathlib.Path(__file__).parent.parent.parent / "install"
RELEASE_PS1 = (INSTALL / "release.ps1").read_text(encoding="utf-8")
REPO = re.search(r"^\$PipeRepo = '([\w.-]+/[\w.-]+)'", RELEASE_PS1, re.MULTILINE)[1]
ASSET = re.search(r"^\$PipeAsset = '([\w.-]+)'", RELEASE_PS1, re.MULTILINE)[1]
SIGNER = re.compile(r"([\w.-]+/[\w.-]+)/\.github/workflows/([\w.-]+)@([\w./-]+)")


def output(*command: str) -> str:
    """What `command` prints; its errors go to the screen, and a failure stops the release."""
    done = subprocess.run(command, check=False, stdout=subprocess.PIPE, encoding="utf-8")
    if done.returncode:
        raise SystemExit(f"{' '.join(command[:3])} failed (exit code {done.returncode}); nothing was published")
    return done.stdout.strip()


def follow(repo: str, run: str) -> None:
    """Waits until `run` ends, and stops unless it succeeded."""
    output("gh", "run", "watch", run, "-R", repo, "--exit-status", "--compact")


def built(tag: str) -> None:
    """Waits for the tag's own release run, and stops unless it left a draft."""
    runs = json.loads(output("gh", "run", "list", "-R", REPO, "--workflow", "release.yml", "--event", "push",
                             "--branch", tag, "--limit", "1", "--json", "databaseId"))
    if not runs:
        raise SystemExit(f"{tag} has no release run: push the tag first")
    follow(REPO, str(runs[0]["databaseId"]))
    if not json.loads(output("gh", "release", "view", tag, "-R", REPO, "--json", "isDraft"))["isDraft"]:
        raise SystemExit(f"{tag} is already published")


def signed(tag: str, signer: str, folder: str) -> pathlib.Path:
    """The tag's program, signed by the workflow `signer`, in `folder`."""
    found = SIGNER.fullmatch(signer)
    if not found:
        raise SystemExit("the signer must be <owner>/<repo>/.github/workflows/<file>@<branch>")
    repo, workflow, branch = found.groups()
    run = output("gh", "api", f"repos/{repo}/actions/workflows/{workflow}/dispatches", "-f", f"ref={branch}",
                 "-f", f"inputs[tag]={tag}", "-F", "return_run_details=true", "-q", ".workflow_run_id")
    follow(repo, run)
    output("gh", "run", "download", run, "-R", repo, "-n", "signed", "-D", folder)
    return pathlib.Path(folder, ASSET)


def check(program: pathlib.Path, tag: str) -> str:
    """Stops unless `program` is signed as the installer asks and is this tag's; its SHA-256."""
    script = "$ErrorActionPreference = 'Stop'; . $env:PUBLISHER_PS1; Assert-PipeSignature $env:PROGRAM; " \
             "(Get-FileHash $env:PROGRAM -Algorithm SHA256).Hash.ToLower()"
    # Without PSModulePath, Windows PowerShell started from PowerShell 7 finds its own modules.
    env = {k: v for k, v in os.environ.items() if k.upper() != "PSMODULEPATH"}
    env |= {"PUBLISHER_PS1": str(INSTALL / "publisher.ps1"), "PROGRAM": str(program)}
    done = subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script],
                          check=False, stdout=subprocess.PIPE, encoding="utf-8", env=env)
    if done.returncode:
        raise SystemExit("the signature is not the publisher's; nothing was published")
    version = output(str(program), "version")
    if version != tag:
        raise SystemExit(f"the signed program is {version}, not {tag}; nothing was published")
    return done.stdout.strip()


def publish(tag: str, program: pathlib.Path, sha256: str) -> None:
    """Adds `program` to the draft and publishes it, once GitHub's digest is `sha256`."""
    output("gh", "release", "upload", tag, str(program), "-R", REPO, "--clobber")
    assets = json.loads(output("gh", "release", "view", tag, "-R", REPO, "--json", "assets"))["assets"]
    if [(a["name"], a["digest"]) for a in assets] != [(ASSET, f"sha256:{sha256}")]:
        raise SystemExit(f"the draft does not hold the signed program alone; {tag} was not published")
    output("gh", "release", "edit", tag, "-R", REPO, "--draft=false", "--latest", "--title", tag)


def main() -> None:
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("tag", help="a tag of main, already pushed, such as v1.2.3")
    args.add_argument("--signer", default=os.environ.get("MESHLESS_SIGNER"),
                      help="<owner>/<repo>/.github/workflows/<file>@<branch> (default: MESHLESS_SIGNER)")
    args.add_argument("--no-publish", action="store_true", help="sign and check only; the release stays a draft")
    given = args.parse_args()
    if not given.signer:
        args.error("name the signing workflow: --signer, or MESHLESS_SIGNER")
    built(given.tag)
    with tempfile.TemporaryDirectory() as folder:
        program = signed(given.tag, given.signer, folder)
        sha256 = check(program, given.tag)
        if not given.no_publish:
            publish(given.tag, program, sha256)
    print(f"{given.tag}: signed, SHA-256 {sha256}, {'still a draft' if given.no_publish else 'published'}")


if __name__ == "__main__":
    main()
