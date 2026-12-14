const el = id => document.getElementById(id)
const steps = [...document.querySelectorAll('[data-step]')]
let step = 0, reverse = false
function show(n) {
  step = n
  const [from,to] = reverse ? ['codex','claude'] : ['claude','codex']
  el('from').textContent = reverse ? 'Codex' : 'Claude Code'
  el('to').textContent = reverse ? 'Claude Code' : 'Codex'
  steps.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===step)))
  el('count').textContent = '0'+(step+1)+' / 03'
  el('next').textContent = ['Review changes →','Preview handoff →','Replay ↻'][step]
  const screens = [
    `<b>$</b> agentshift export --from ${from} \\
    --next "Add a regression test"

Saved locally · 2 messages · 1 changed path

<b>user</b>       Fix duplicate search results.
<b>assistant</b>  Grouped by SKU. Tests pending.`,
    `<b>$</b> agentshift import

Saved: main @ c80e2c5411
Now:   main @ 1621ca2413
<strong>WARNING · Changed since export: commit</strong>

## Changed paths at export (1)
 M src/search.ts`,
    `<b>$</b> agentshift import --to ${to}

<strong>WARNING · Changed since export: commit</strong>
## next
Add a regression test

Send this prompt to ${to}? [y/N] ▍`
  ]
  el('screen').innerHTML = screens[step]
}
steps.forEach((b,i)=>b.onclick=()=>show(i))
el('next').onclick=()=>show((step+1)%3)
el('swap').onclick=()=>{ reverse=!reverse;show(step) }
show(0)
let timer
el('copy').onclick=async()=>{
  const status=el('status')
  clearTimeout(timer)
  try {
    await navigator.clipboard.writeText(el('install').textContent)
    status.textContent='Copied. Paste in your terminal to install.'
  } catch {
    window.getSelection().selectAllChildren(el('install'))
    status.textContent='Command selected. Use Copy to continue.'
  }
  timer=setTimeout(()=>status.textContent='Node.js 22+  ·  Git  ·  macOS & Linux',3500)
}
