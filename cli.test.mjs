import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
const cli=fileURLToPath(new URL('cli.mjs',import.meta.url))
function setup(t) {
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'shift-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
 const cwd=home+'/repo'
 fs.mkdirSync(cwd)
 const env={HOME:home,PATH:process.env.PATH}
 function run(...args){
   const r=spawnSync(args[0],args.slice(1),{cwd,env,encoding:'utf8'})
   return {out:r.stdout+r.stderr,status:r.status}
 }
 const call=(...args)=>run(process.execPath,cli,...args)
 run('git','init','-b','main')
 function log(name,rows){
   const f=home+'/'+name+'.jsonl'
   fs.mkdirSync(path.dirname(f),{recursive:true})
   fs.writeFileSync(f,rows.map(r=>JSON.stringify(r)).join('\n')+'\n{')
   return f
 }
 return {home,cwd,call,run,log}
}
test('Codex discovery, partial JSONL, redaction and exclusion of tool output',t=>{
 const {cwd,log,call}=setup(t)
 log('.codex/sessions/2026/12/15/demo',[{type:'session_meta',payload:{cwd}},
 {type:'event_msg',payload:{type:'user_message',message:'Fix search sk-abcdefghijklmnop'}},
 {type:'response_item',payload:{output:'hidden'}},
 {type:'event_msg',payload:{type:'agent_message',message:'Testing'}}])
 assert.equal(call('export','--from','codex').status,0)
 const {out}=call('import')
 assert.match(out,/Fix search \[redacted\]/)
 assert.match(out,/Testing/)
 assert.doesNotMatch(out,/hidden|abcdefghijkl/)
})
test('Claude text blocks, no tool results, max six turns',t=>{
 const {cwd,log,call}=setup(t)
 log('.claude/projects/demo/a',Array.from({length:8},(_,i)=>({cwd,type:'assistant',message:{content:[{type:'text',text:'turn'+i},{type:'tool_result',content:'hidden'}]}})))
 assert.equal(call('export','--from','claude').status,0)
 const {out}=call('import')
 assert.match(out,/turn7/)
 assert.doesNotMatch(out,/hidden|turn1/)
})
test('reject unrelated checkout and preserve previous snapshot',t=>{
 const {cwd,call,log}=setup(t)
 call('export','--task','original')
 const f=log('wrong',[{cwd:cwd+'2',type:'user',message:{content:'unrelated'}}])
 assert.equal(call('export','--from','claude','--session',f).status,1)
 assert.match(call('import').out,/original/)
})
test('detect edited dirty file, commit and branch change',t=>{
 const {cwd,call,run}=setup(t)
 fs.writeFileSync(cwd+'/a','secret content')
 call('export','--task','search')
 assert.match(call('import').out,/No Git drift/)
 assert.doesNotMatch(call('import').out,/secret content/)
 fs.appendFileSync(cwd+'/a','!')
 assert.match(call('import').out,/Changed since export: working tree/)
 run('git','add','a')
 run('git','-c','user.email=test@example.org','-c','user.name=Demo','commit','-m','demo')
 run('git','switch','-c','new')
 assert.match(call('import').out,/branch, commit, working tree/)
})
test('private permissions, clear and non-interactive guard',t=>{
 const {home,call}=setup(t)
 call('export','--task','test','--decision','password=abc')
 const dir=home+'/.agentshift/'
 assert.equal(fs.statSync(dir+fs.readdirSync(dir)[0]).mode&511,384)
 assert.doesNotMatch(call('import').out,/abc/)
 assert.match(call('import','--to','claude').out,/Interactive confirmation required/)
 assert.equal(call('clear').status,0)
 assert.equal(call('import').status,1)
})
test('nested checkout and symlinked transcript are excluded',t=>{
 const {cwd,call,run,log,home}=setup(t)
 run('git','init','nested')
 const f=log('nested',[{cwd:cwd+'/nested',type:'user',message:{content:'wrong'}}])
 assert.equal(call('export','--from','claude','--session',f).status,1)
 const good=log('real',[{cwd,type:'user',message:{content:'ok'}}])
 fs.symlinkSync(good,home+'/alias')
 assert.equal(call('export','--from','claude','--session',home+'/alias').status,1)
 assert.equal(call('export','--from','claude','--session',good).status,0)
})
test('corrupt snapshot does not leak text in parse errors',t=>{
 const {home,call}=setup(t)
 call('export','--task','review')
 const dir=home+'/.agentshift/'
 fs.writeFileSync(dir+fs.readdirSync(dir)[0],'bad private_text')
 const r=call('import')
 assert.equal(r.status,1)
 assert.doesNotMatch(r.out,/private_text/)
 assert.match(r.out,/Invalid snapshot/)
})
test('refuse unsafe directory for all commands',t=>{
 const {home,call}=setup(t)
 fs.symlinkSync(home,home+'/.agentshift')
 for(const args of [['export','--task','x'],['import'],['clear']])
   assert.equal(call(...args).status,1)
})
test('terminal controls and private keys removed before saving',t=>{
 const {call}=setup(t)
 call('export','--task','hello\x1b[33m\n-----BEGIN PRIVATE KEY-----\nsensitive\n-----END PRIVATE KEY-----')
 const {out}=call('import')
 assert.match(out,/hello/)
 assert.doesNotMatch(out,/\x1b|sensitive/)
})
test('no Git repo or invalid options fail closed',t=>{
 const {call,run}=setup(t)
 assert.equal(call('export','--from','unknown').status,1)
 assert.equal(call('export','--session','x').status,1)
 assert.equal(call('import','--to','echo').status,1)
 assert.equal(run(process.execPath,cli,'--version').out.trim(),'0.2.0')
})
