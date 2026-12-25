# MeshLess - rules for working in this repo

## The goal: as little code of our own as possible
- Before writing anything, look for a large, maintained library or ready tool that does it,
  and use it. Our code is only the glue between those pieces.
- Pick libraries by evidence: stars, recent releases, active maintainers, a license that allows
  our use, and explicit support for what we need (Windows, IPv6). Record why in `docs/`.
- Do not fork or patch a library to bend it. If one does not fit, choose another.
- Never copy code from a library with a license that would change ours (e.g. AGPL into MIT).

## Structure
- One folder per feature (`pipe/`, `worker/`, `site/`, `mcp/`, `install/`, `tools/rollout/`),
  each with its own short README: what it does, which libraries it uses, how to run and test it.
- Shared code lives in one place per language and is reused, never copied. Zero duplicated blocks.
- Each file and each function does one thing. If it has two reasons to change, split it.
- **Every source file is at most 150 lines. Hard limit, no exceptions.** Aim for under 100.
  When a file is about to pass 150, split it into focused modules before adding more.
- Clear names over comments. A comment explains why, never what.
- What crosses between parts (routes, messages, channel labels, config fields, shared names) is
  written once, in `docs/protocol.md`; change it there in the same change as the code.

## This repo is public
- Never commit secrets, keys, tokens, account ids, passwords, or `.env` files.
- Never commit personal details: real IP addresses, host or computer names, emails, people's
  names, locations. Use placeholders such as `203.0.113.10` or `pc-1` in docs and tests.
- Configuration that is specific to one installation lives outside the repo (environment
  variables or a local config file listed in `.gitignore`).

## Fixing problems
- Find the root cause and fix it at its source. No workarounds that hide a symptom.
- Prefer push and events over polling.
- After any refactor, prove behaviour is unchanged (tests or byte-identical output).
- CI (`.github/workflows/check.yml`) runs Go's vet, tests (with `-race`) and build (and checks the generated
  `keysyms.txt` against the noVNC version `site/index.html` pins), `tsc` and a dry-run bundle of
  the hub, the MCP's pytest and ruff (also on `tools/`; its tests marked `windows` on a Windows
  runner), and PSScriptAnalyzer
  (`.github/PSScriptAnalyzerSettings.psd1`). Actions are pinned by commit.

## Releasing
- A tag `v*` on main runs every CI check on the tagged commit and only then builds
  `MeshLess-pipe.exe` and opens a draft release (`release.yml`). `tools/release/` then has the
  program signed and publishes it; never publish a draft by hand. `install/install.ps1`
  installs the latest release, or `-Version <tag>`. Update PCs that run MeshLess with
  `tools/rollout/`, and try install changes on one PC first (`--ref <branch>`).

## Facts the design rests on (measured, see `docs/findings.md`)
- Direct IPv6 works between peers behind carrier NAT once both sides send first.
- Direct IPv4 works too, but some ISPs send one socket out through several public addresses:
  always ask STUN servers in several networks and offer every address found.
- A relay (Cloudflare TURN) is on (since 2026-12-18) and only a fallback: connections stay direct,
  and a relay-only one connected in about 1 s with an 18 ms round trip. The hub hands TURN out only
  while 30 days of its use are under 800 GB, before the free 1,000 GB a month end, since
  Cloudflare has no spending cap for it.
