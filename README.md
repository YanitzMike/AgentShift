<p align="center"><a href="https://yanitzmike.github.io/AgentShift/"><img src="docs/flow.webp" width="100%" alt="Two intertwined streams of blue and orange light"></a></p>
<h1 align="center">AgentShift</h1>
<p align="center"><strong>Switch agents. Keep context.</strong><br>Move a task between Claude Code and Codex in one Git checkout.</p>
<p align="center"><a href="https://yanitzmike.github.io/AgentShift/#demo">Interactive demo</a> · <a href="#quick-start">Quick start</a> · <a href="START-RU.md">Русский</a> · <a href="CONTRIBUTING.md">Contribute</a></p>
<p align="center"><a href="https://github.com/YanitzMike/AgentShift/actions/workflows/test.yml"><img src="https://github.com/YanitzMike/AgentShift/actions/workflows/test.yml/badge.svg" alt="CLI tests"></a> &nbsp; 0.2.0 beta · MIT · Zero runtime dependencies</p>

## Quick start

Install with Node.js 22+, npm and Git on macOS or Linux.

```sh
npm install -g github:YanitzMike/AgentShift
```

In your project, save recent context, review changes and open a new Codex session.

```sh
agentshift export --from claude --next "Reproduce the failing search test"
agentshift import
agentshift import --to codex
```

For the reverse direction use `agentshift export --from codex` and `agentshift import --to claude`. Requires the target CLI on PATH and signed in. Answer y to start a fresh interactive session with the displayed prompt. Plain import just prints Markdown. No native history is modified.

![Messages and notes move through Git review to a new CLI session](docs/handoff.svg)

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
