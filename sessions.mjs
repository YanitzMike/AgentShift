import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {createInterface} from 'node:readline'

export function clean(s) {
  return String(s)
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/gi,'[private key removed]')
    .replace(/\b(?:sk-[\w-]{12,}|gh[pousr]_[\w-]{12,}|github_pat_[\w-]+|AKIA[A-Z0-9]{16}|xox[baprs]-[\w-]+)/g,'[redacted]')
    .replace(/(https?:\/\/)[^\s/@]+@/gi,'$1[redacted]@')
    .replace(/\bBearer\s+\S+/gi,'Bearer [redacted]')
    .replace(/((?:password|passwd|secret|token|api[_-]?key|authorization|cookie)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\n]+)/gi,'$1[redacted]')
    .replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ')
    .trim()
}

function* logs(dir, depth) {
  if (!fs.existsSync(dir)||!fs.lstatSync(dir).isDirectory()) return
  for (const ent of fs.readdirSync(dir,{withFileTypes:true})) {
    const file=path.join(dir,ent.name)
    if (ent.isDirectory() && depth>0) yield* logs(file,depth-1)
    if (ent.isFile() && file.endsWith('.jsonl')) yield file
  }
}

async function parse(file, source, root) {
  let matched=false, turns=[]
  const input=fs.createReadStream(file,{encoding:'utf8',flags:fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW})
  try {
    for await (const line of createInterface({input,crlfDelay:Infinity})) {
      let row
      try {row=JSON.parse(line)} catch {continue}
      if (!row || typeof row!=='object') continue
      const p=row.payload
      const cwd=source==='codex' ? (row.type==='session_meta' && p?.cwd) : row.cwd
      if (typeof cwd==='string') {
        if (!path.isAbsolute(cwd)) return
        let real
        try {real=fs.realpathSync(cwd)} catch {return}
        const rel=path.relative(root,real)
        if (rel==='..'||rel.startsWith('../')||path.isAbsolute(rel)) return
        for(let d=real;d!==root;d=path.dirname(d)) {
          if(fs.existsSync(path.join(d,'.git'))||d===path.dirname(d)) return
        }
        matched=true
      }
      if (!matched || row.isSidechain || row.isMeta) continue
      let role,body
      if(source==='codex') {
        if(row.type!=='event_msg'||!['user_message','agent_message'].includes(p?.type)) continue
        role=p.type==='user_message'?'user':'assistant'
        body=p.message
      } else {
        if(!['user','assistant'].includes(row.type)) continue
        role=row.type
        body=row.message?.content
        if(Array.isArray(body)) body=body.filter(b=>b?.type==='text').map(b=>b.text).join('\n')
      }
      if(typeof body!=='string'||/^\s*<(?:system-reminder|command-name|local-command|environment_context)/.test(body)) continue
      const msg=clean(body)
      if(msg) turns.push({role,text:msg.length>1500?msg.slice(0,1499)+'…':msg})
      if(turns.length>6) turns.shift()
    }
  } finally {input.destroy()}
  if(turns.length) return turns
}

export async function recent(source,root,file) {
  const home=os.homedir()
  const dir=source==='codex'?path.join(process.env.CODEX_HOME||path.join(home,'.codex'),'sessions'):
    path.join(process.env.CLAUDE_CONFIG_DIR||path.join(home,'.claude'),'projects')
  const files=file?[file]:[...logs(dir,source==='codex'?3:1)]
  const ordered=[]
  for (const f of files) {
    let st
    try {st=fs.lstatSync(f)} catch(e) {if(file||e.code!=='ENOENT') throw e;continue}
    if(st.isFile()) ordered.push({f,time:st.mtimeMs,size:st.size})
  }
  ordered.sort((a,b)=>b.time-a.time)
  for (const {f,size} of ordered.slice(0,100)) {
    if(size>128*1024*1024) throw Error('Session larger than 128 MiB. Use a smaller --session or manual --task.')
    const turns=await parse(f,source,root)
    if(turns) return turns
  }
  throw Error('No matching transcript. Specify --session PATH or use export --task "..." without --from.')
}
