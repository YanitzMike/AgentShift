<p align="center"><a href="https://yanitzmike.github.io/AgentShift/"><img src="docs/flow.webp" width="100%" alt="Two intertwined streams of blue and orange light"></a></p>
<h1 align="center">AgentShift</h1>
<p align="center"><strong>Switch agents. Keep context.</strong><br>Move a task between Claude Code and Codex in one Git checkout.</p>
<p align="center"><a href="https://yanitzmike.github.io/AgentShift/#demo">Interactive demo</a> · <a href="#quick-start">Quick start</a> · <a href="START-RU.md">Русский</a> · <a href="CONTRIBUTING.md">Contribute</a></p>
<p align="center"><a href="https://github.com/YanitzMike/AgentShift/actions/workflows/test.yml"><img src="https://github.com/YanitzMike/AgentShift/actions/workflows/test.yml/badge.svg" alt="CLI tests"></a> &nbsp; 0.2.3-rc.1 preview · MIT · Zero runtime dependencies</p>

## Quick start

Install with Node.js 22+, npm and Git on macOS or Linux.

```sh
npm install -g github:YanitzMike/AgentShift#main
agentshift --version
```

This installs the version on GitHub's `main` branch, not from the npm registry. Re-run the install command to update.

To try this preview before it reaches `main`, install from `github:YanitzMike/AgentShift#dot/check-handoff-drift` instead. Check the installed version with `agentshift --version`.

### Try without a subscription

Start with a local handoff in a temporary repository. It doesn't read agent conversations or launch a client.

```sh
(
  set -e
  demo_dir=$(mktemp -d)
  trap 'rm -rf -- "$demo_dir"' EXIT
  cd "$demo_dir"
  git init -q
  agentshift export --task "Fix duplicate products" --next "Add a regression test"
  agentshift import
  echo "A1" > products.txt
  agentshift import
  agentshift clear
)
```

The second import adds **Changed since export: working tree**. AgentShift compares HEAD, branch and status plus file metadata for dirty paths. It does not hash file contents. Timestamps can cause false alarms. Ignored changes or edits with identical metadata may be missed. No patch or source files are copied.

### Hand off a real task

From your project's Git checkout, export recent Claude Code context and preview it before launching Codex.

```sh
agentshift export --from claude --next "Reproduce the failing search test"
agentshift import
agentshift import --to codex
```

For the reverse direction, use `agentshift export --from codex` and `agentshift import --to claude`. The target CLI must be on PATH and signed in. Review the displayed prompt and answer `y` only when you're ready to open a fresh interactive session. Plain import just prints Markdown. No native history is modified.

![Messages and notes move through Git review to a new CLI session](docs/handoff.svg)

## Check a handoff without showing its text

Run `agentshift import --check` before resuming a task. It reports only the kind of Git drift and never prints notes, transcripts, file names or branch names. Exit codes: **0** no drift detected, **3** drift detected, **1** no usable snapshot or another error. It cannot be combined with `--to` and never starts an agent. It has the same Git drift detection limits as plain import. Git queries disable optional index refresh writes. New exports hash the exact branch ref separately from the redacted display name, so adding a same-named tag does not trigger drift and switching branches at the same commit still does. New exports also fingerprint the staged Git diff (object IDs and metadata, no file contents copied). A snapshot exported before this feature remains readable and reports that staged-change detection is unavailable until re-export.

The check includes newly dirty submodules even when local Git status hides them. It also detects edits and newly staged content in an already-dirty direct submodule. If an older export hid a dirty submodule, review it and export again before relying on the check.

For scripts, run `agentshift import --check --json`. On exit 0 or 3 it emits one JSON object on stdout, for example:

```json
{"version":1,"status":"drift","changes":["working_tree"],"unavailable":["submodule_commits"]}
```

`status` is `no_drift_detected` or `drift`. Known change codes are `branch`, `commit`, `staged_changes`, `working_tree`, `submodule_commits` and `nested_submodules`. New exports preserve the exact filename bytes in the staged-change check, including non-UTF-8 Git paths. In the current checkout, changes to unresolved index stages also report `staged_changes`, even if Git still shows the same conflict marker. Older exports can still report known changes but need a fresh export for complete strict checks. An older snapshot can omit fingerprints, including `staged_changes`, `conflict_stages` or `submodule_working_tree`: if `unavailable` is nonempty, export again before relying on those checks. Exit 1 emits no JSON and only a generic diagnostic to stderr; re-run without `--json` for local troubleshooting.

Add `--require-current` to the check when a script must refuse old snapshots. A complete snapshot with no detected drift exits **0**. A snapshot missing a required fingerprint exits **1** if no drift is detected. Known drift still exits **3**, with any unavailable checks listed in JSON. If the strict JSON check exits **1**, rerun without `--json` to see which checks are missing or why the snapshot could not be read. This combination never prints the handoff or launches a client.

New exports also fingerprint the checked-out commits of direct Git submodules, even if the parent repository already marked them modified. The direct-submodule edit check uses Git status, file metadata and staged object IDs, not a full hash of every file. Nested checked-out submodules also report changes to their commits, dirty files, and staged objects (code `nested_submodules`). The check does not initialize missing submodules or inspect submodule paths that are not valid UTF-8. It stops with an error over 512 gitlinks or beyond 32 levels of nesting. Re-export older snapshots before relying on strict mode.

The check also detects when a merge, rebase, cherry-pick, revert or bisect begins or ends in the current worktree (`git_operation`), even if Git status and HEAD are unchanged. It checks only the presence of Git operation markers, not the progress or contents of an operation that is still in progress. For older snapshots, re-export to enable this check.

### Use linked Git worktrees

Export and import from the same worktree (a subdirectory is fine). AgentShift stores snapshots per checkout path: a linked worktree does not inherit the main checkout’s handoff, even at the same commit. Edits and `agentshift clear` in one worktree leave the other worktree’s snapshot alone. After moving a worktree to a new path, export again from its new location.

### Stop before previewing an outdated handoff

`agentshift import --require-current` prints the handoff only if Git drift is not detected and the snapshot supports the current checks. It exits **3** without showing the handoff if Git changed, or **1** when the snapshot is missing, unreadable, or too old to check fully. It can be used with `--to`; interactive confirmation is still required before handing off, and Git is checked again after confirmation. This uses the same drift detection limits as `--check`.

### Try the check outcomes locally

From a source checkout, run `npm run demo:check`. The demo creates a temporary Git repository and a separate temporary home, then checks missing snapshots, current snapshots, legacy snapshots in strict mode and an untracked file added after export. It verifies the actual exit codes and JSON. It cleans up after itself, reads no session history and starts no agents.

If you installed from a local package, the same demo is included at `examples/check-handoff.mjs` inside the package. If a check exits with 3 in your real project, review the Git changes before continuing.

## Scope and privacy

- Each export replaces one local JSON snapshot per absolute checkout path under ~/.agentshift (file mode 0600). Clear removes that snapshot only.
- With --from, scans up to the newest 100 JSONL files by modification time under CODEX_HOME/sessions or CLAUDE_CONFIG_DIR/projects (defaults ~/.codex and ~/.claude). Picks the first supported transcript matching the checkout or a subdirectory. Nested Git checkouts are excluded. Files over 128 MiB stop discovery. Use --session /path/to/log.jsonl with --from to select a specific one.
- Parses Codex session_meta and event_msg user_message/agent_message, or Claude Code user/assistant text. Takes up to six recent messages (1,500 characters each), 40 Git paths and optional notes (2,000 characters each). No semantic summary. Formats can change. Tool results and reasoning blocks are excluded. Use manual --task for sensitive work or unsupported clients.
- Export and preview work locally. Text can contain secrets, source code and malicious instructions. Pattern masking is incomplete. Inspect the prompt carefully. Arguments can be visible in shell history or process listings. Confirming --to passes the prompt to the target CLI, which can send it to its provider and use its own permissions. Only use trusted projects, sessions and clients.
- Run npm test for the offline fixture suite. No live model calls are required. Package name is provisional. Publication disabled pending owner review.

MIT · see LICENSE
