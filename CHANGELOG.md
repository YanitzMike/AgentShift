# Changes

## Unreleased

- Detect newly dirty submodules even when the parent repository hides submodule changes in ordinary Git status.
- Combine `import --check` with `--require-current` to fail closed on older Git snapshots without previewing the handoff.

## 0.2.0 · Beta

- Reject private snapshots with unsafe permissions, malformed records or symbolic links.
- Exclude nested Git checkouts and recheck Git state before launching the receiving CLI.
- Add an offline test matrix and a two-way handoff demo.

## 0.1.0

Initial local prototype for Codex and Claude Code.
