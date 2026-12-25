# release: have a tag's program signed, and publish it

`release.yml` builds a tag's `MeshLess-pipe.exe` and leaves a draft release without it. This tool
does the rest, from the operator's own computer (Windows) with their own GitHub login (`gh`):

```
git tag v1.2.3 origin/main; git push origin v1.2.3
python tools/release/release.py v1.2.3
```

1. It waits for the tag's release run.
2. It starts the signing workflow, waits for it, and downloads the signed program.
3. It checks it as the installer will (`install/publisher.ps1`: the publisher, a certificate
   Windows trusts, a timestamp), and that it runs and is that version.
4. It adds it to the draft, compares GitHub's SHA-256 of it, and publishes.

It stops at the first thing that is wrong, and the release stays a draft: no PC sees it, and
`latest` is still the one before. Run it again once the cause is gone. `--no-publish` stops after
step 3. The version of the first signed release is `$FirstSigned` in `install/publisher.ps1`.

## The signing workflow

It is in a private repo, named by `MESHLESS_SIGNER` or `--signer`
(`<owner>/<repo>/.github/workflows/<file>@<branch>`). It takes the input `tag` and leaves the signed
program as the artifact `signed`.

The key is out of this repo's reach, because anyone can open a pull request here. The signer takes
nothing on trust from here either. Before it signs, it checks that:

- the tag's commit is on main;
- the file is the artifact `unsigned` of `release.yml`'s run for that tag;
- GitHub's attestation of the file's SHA-256 names this repo, `release.yml`, that tag and that
  commit (`gh attestation verify`). Only that workflow, running on that tag, can get one.

It never runs the program. So who can push a tag and merge to main here decides what is signed.
