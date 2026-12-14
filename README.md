# AgentShift

Switch between Claude Code and Codex in the same Git checkout. Review what changed before handing off. No runtime dependencies.

**0.2.0 beta**  ·  MIT  ·  Node.js 22+  ·  macOS / Linux  ·  [Русский](START-RU.md)

| Save | Review | Continue |
| --- | --- | --- |
| Up to 6 messages, notes and 40 paths | Compare branch, HEAD and dirty file metadata | Start a fresh client after confirmation |

> Example handoff after another developer's commit
>
> **Saved** main @ c80e2c5411 → **Now** main @ 1621ca2413
>
> **WARNING · Changed since export: commit**
>
> Next step · Run the SKU regression test.

## Quick start

Node.js 22+, npm, Git, macOS or Linux. Install directly from GitHub with `npm install -g github:YanitzMike/AgentShift`. From the extracted source folder run `npm install -g .` and keep the folder in place, or install the packaged .tgz instead. In your project:

```sh
agentshift export --from claude --next "Reproduce the failing search test"
agentshift import
agentshift import --to codex
```

For the reverse direction use `agentshift export --from codex` and `agentshift import --to claude`. Requires the target CLI on PATH and signed in. Answer y to start a fresh interactive session with the displayed prompt. Plain import just prints Markdown. No native history is modified.

## Try without a subscription

```sh
mkdir shift-demo && cd shift-demo && git init
agentshift export --task "Fix duplicate products" --decision "Group by SKU" --error "Two rows for A1" --next "Add regression test"
echo "A1" > products.txt
agentshift import
agentshift clear
```

Look for **Changed since export: working tree**. AgentShift compares HEAD, branch and status plus file metadata for dirty paths. It does not hash file contents. Timestamps can cause false alarms. Ignored changes or edits with identical metadata may be missed. No patch or source files are copied.

## Scope and privacy

- Each export replaces one local JSON snapshot per absolute checkout path under ~/.agentshift (file mode 0600). Clear removes that snapshot only.
- With --from, scans up to the newest 100 JSONL files by modification time under CODEX_HOME/sessions or CLAUDE_CONFIG_DIR/projects (defaults ~/.codex and ~/.claude). Picks the first supported transcript matching the checkout or a subdirectory. Nested Git checkouts are excluded. Files over 128 MiB stop discovery. Use --session /path/to/log.jsonl with --from to select a specific one.
- Parses Codex session_meta and event_msg user_message/agent_message, or Claude Code user/assistant text. Takes up to six recent messages (1,500 characters each), 40 Git paths and optional notes (2,000 characters each). No semantic summary. Formats can change. Tool results and reasoning blocks are excluded. Use manual --task for sensitive work or unsupported clients.
- Export and preview work locally. Text can contain secrets, source code and malicious instructions. Pattern masking is incomplete. Inspect the prompt carefully. Arguments can be visible in shell history or process listings. Confirming --to passes the prompt to the target CLI, which can send it to its provider and use its own permissions. Only use trusted projects, sessions and clients.
- Run npm test for the offline fixture suite. No live model calls are required. Package name is provisional. Publication disabled pending owner review.

MIT · see LICENSE
