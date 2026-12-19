# Changes

## 0.2.3-rc.1 · Preview

- Show which Git checks are missing from older handoffs in strict mode, with a concrete re-export hint.
- Add local, subscription-free onboarding in English and Russian.
- Show per-command help outside Git without touching local handoffs.
- Refuse non-interactive client launches before printing saved handoff text.

## 0.2.2 · Beta

- Detect pending Git operations and changed unresolved index stages, even when ordinary Git status is unchanged.
- Detect checked-out commit and staged or working changes in nested submodules.
- Check exact branch identities and non-UTF-8 staged paths; keep read-only checks from refreshing the Git index.
- Use the package version for the CLI banner and `--version`. Older handoffs remain readable; re-export to enable the new strict checks.

## 0.2.1 · Beta

- Add read-only Git drift checks, with JSON for scripts and an opt-in strict mode.
- Detect staged changes, direct submodule commit changes and newly dirty submodules, even if ordinary Git status hides them.
- Verify the shipped npm package offline. Test non-UTF-8 filenames where the filesystem supports them.

## 0.2.0 · Beta

- Reject private snapshots with unsafe permissions, malformed records or symbolic links.
- Exclude nested Git checkouts and recheck Git state before launching the receiving CLI.
- Add an offline test matrix and a two-way handoff demo.

## 0.1.0

Initial local prototype for Codex and Claude Code.
