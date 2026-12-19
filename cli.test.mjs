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
 function runFrom(dir,...args){
   const r=spawnSync(args[0],args.slice(1),{cwd:dir,env,encoding:'utf8'})
   return {out:r.stdout+r.stderr,status:r.status}
 }
 const run=(...args)=>runFrom(cwd,...args)
 const callFrom=(dir,...args)=>runFrom(dir,process.execPath,cli,...args)
 const call=(...args)=>callFrom(cwd,...args)
 run('git','init','-b','main')
 function log(name,rows){
   const f=home+'/'+name+'.jsonl'
   fs.mkdirSync(path.dirname(f),{recursive:true})
   fs.writeFileSync(f,rows.map(r=>JSON.stringify(r)).join('\n')+'\n{')
   return f
 }
 return {home,cwd,call,callFrom,run,log}
}
test('subcommand help works outside Git without reading or creating snapshots',t=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'shift-help-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
 for(const [cmd,expected] of [['export',/--task/],['import',/--check/],['clear',/current checkout/]]){
   for(const flag of ['--help','-h']){
     const r=spawnSync(process.execPath,[cli,cmd,flag],{cwd:home,env:{HOME:home,PATH:home},encoding:'utf8'})
     assert.equal(r.status,0)
     assert.equal(r.stderr,'')
     assert.match(r.stdout,expected)
     assert.ok(r.stdout.includes('agentshift '+cmd))
   }
 }
 assert.deepEqual(fs.readdirSync(home),[])
})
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
test('non-interactive handoff does not print the private preview',t=>{
 const {home,cwd,call}=setup(t)
 const note='Private example for preview only'
 assert.equal(call('export','--task',note).status,0)
 for(const client of ['codex','claude']){
   const r=spawnSync(process.execPath,[cli,'import','--to',client],
     {cwd,env:{HOME:home,PATH:process.env.PATH},encoding:'utf8',input:'y\n'})
   assert.equal(r.status,1)
   assert.equal(r.stdout,'')
   assert.match(r.stderr,/Interactive confirmation required/)
   assert.ok(!r.stderr.includes(note))
 }
 assert.ok(call('import').out.includes(note))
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
 assert.equal(run(process.execPath,cli,'--version').status,0)
})

test('check reports Git drift without printing handoff or launching an agent',t=>{
 const {cwd,call,run}=setup(t)
 assert.equal(call('import','--check').status,1)
 fs.writeFileSync(cwd+'/private-file-name','original')
 assert.equal(call('export','--task','private handoff text').status,0)
 assert.deepEqual(call('import','--check'),{out:'No Git drift detected.\n',status:0})
 fs.appendFileSync(cwd+'/private-file-name',' edited')
 assert.deepEqual(call('import','--check'),{out:'Git drift: working tree\n',status:3})
 run('git','add','private-file-name')
 run('git','-c','user.email=test@example.org','-c','user.name=Demo','commit','-m','demo')
 run('git','switch','-c','private-branch-name')
 assert.deepEqual(call('import','--check'),{out:'Git drift: branch, commit, working tree\n',status:3})
 const mixed=call('import','--check','--to','codex')
 assert.equal(mixed.status,1)
 assert.match(mixed.out,/cannot be combined/)
 assert.doesNotMatch(mixed.out,/private handoff text|private-file-name|private-branch-name/)
 assert.match(call('import').out,/private handoff text/)
})

test('detect a changed staged version when neither status nor the file on disk changes',t=>{
 const {cwd,call,run}=setup(t)
 const name='product list.txt'
 fs.writeFileSync(cwd+'/'+name,'base')
 assert.equal(run('git','add','--',name).status,0)
 assert.equal(run('git','-c','user.email=test@example.org','-c','user.name=Demo','commit','-m','base').status,0)
 fs.writeFileSync(cwd+'/'+name,'first staged version')
 assert.equal(run('git','add','--',name).status,0)
 fs.writeFileSync(cwd+'/'+name,'unchanged working copy')
 const before=run('git','status','--porcelain').out
 assert.equal(call('export','--task','local note').status,0)
 // Prepare a new blob without modifying the working copy.
 const alternative=cwd+'/staged-fixture'
 fs.writeFileSync(alternative,'second staged version')
 const object2=run('git','hash-object','-w','--','staged-fixture')
 fs.unlinkSync(alternative)
 assert.equal(object2.status,0)
 assert.equal(run('git','update-index','--cacheinfo','100644,'+object2.out.trim()+','+name).status,0)
 assert.equal(run('git','status','--porcelain').out,before)
 assert.equal(fs.readFileSync(cwd+'/'+name,'utf8'),'unchanged working copy')
 assert.deepEqual(call('import','--check'),{out:'Git drift: staged changes\n',status:3})
 assert.match(call('import').out,/Changed since export: staged changes/)
})

test('legacy snapshots remain readable and report that a new export is needed',t=>{
 const {home,call}=setup(t)
 assert.equal(call('export','--task','local note').status,0)
 const dir=path.join(home,'.agentshift')
 const file=path.join(dir,fs.readdirSync(dir)[0])
 const saved=JSON.parse(fs.readFileSync(file,'utf8'))
 delete saved.git.indexStamp
 delete saved.git.indexBytesStamp
 delete saved.git.submoduleStamp
 fs.writeFileSync(file,JSON.stringify(saved))
 const check=call('import','--check')
 assert.equal(check.status,0)
 assert.match(check.out,/predates staged-change detection/)
 assert.match(check.out,/predates submodule commit detection/)
 assert.doesNotMatch(check.out,/local note/)
 assert.match(call('import').out,/local note/)
})

test('check works from a nested directory with spaces and Unicode',t=>{
 const {home,cwd,call}=setup(t)
 const nested=path.join(cwd,'каталог с пробелом')
 fs.mkdirSync(nested)
 const name=path.join(nested,'產品 list.txt')
 fs.writeFileSync(name,'first')
 assert.equal(call('export','--task','private local note').status,0)
 const check=()=>spawnSync(process.execPath,[cli,'import','--check'],{
   cwd:nested,env:{HOME:home,PATH:process.env.PATH},encoding:'utf8'
 })
 assert.equal(check().status,0)
 fs.appendFileSync(name,' second')
 const r=check()
 assert.equal(r.status,3)
 assert.equal(r.stdout,'Git drift: working tree\n')
 assert.doesNotMatch(r.stdout,/產品|каталог|private local note/)
})

test('non-UTF-8 filenames remain distinct and detect edits without printing paths',{skip:process.platform==='win32'},t=>{
 const {cwd,call}=setup(t)
 const name=Buffer.concat([Buffer.from(cwd+'/private-file-'),Buffer.from([0xff])])
 const other=Buffer.concat([Buffer.from(cwd+'/private-file-'),Buffer.from([0xfe])])
 try {
   fs.writeFileSync(name,'first')
   fs.writeFileSync(other,'other')
 } catch(error) {
   if(error.code !== 'EILSEQ') throw error
   t.skip('This filesystem rejects non-UTF-8 filenames')
   return
 }
 assert.equal(call('export','--task','private local note').status,0)
 assert.equal(call('import','--check').status,0)
 fs.appendFileSync(name,' second')
 assert.deepEqual(call('import','--check'),{out:'Git drift: working tree\n',status:3})
})

test('detect a second checked-out submodule commit even when parent status stays the same',t=>{
 const {cwd,call,run}=setup(t)
 const child='private module'
 fs.mkdirSync(path.join(cwd,child))
 const inChild=(...args)=>run('git','-C',child,...args)
 const commit=(message)=>['-c','user.email=test@example.org','-c','user.name=Demo','commit','-m',message]
 assert.equal(inChild('init','-b','main').status,0)
 fs.writeFileSync(path.join(cwd,child,'tracked.txt'),'base')
 assert.equal(inChild('add','tracked.txt').status,0)
 assert.equal(inChild(...commit('base')).status,0)
 assert.equal(run('git','add','--',child).status,0)
 assert.equal(run('git',...commit('gitlink')).status,0)
 function next(contents) {
   fs.writeFileSync(path.join(cwd,child,'tracked.txt'),contents)
   assert.equal(inChild('add','tracked.txt').status,0)
   assert.equal(inChild(...commit(contents)).status,0)
 }
 next('first')
 const before=run('git','status','--porcelain').out
 assert.equal(call('export','--task','private note').status,0)
 assert.equal(call('import','--check').status,0)
 next('second')
 assert.equal(run('git','status','--porcelain').out,before)
 assert.deepEqual(call('import','--check'),{out:'Git drift: submodule commits\n',status:3})
 assert.match(call('import').out,/Changed since export: submodule commits/)
})

test('detect new submodule work even when parent status is configured to ignore it',t=>{
 const {cwd,call,run}=setup(t)
 const child='private module'
 const modulePath=path.join(cwd,child)
 fs.mkdirSync(modulePath)
 const inChild=(...args)=>run('git','-C',child,...args)
 const commit=(message)=>['-c','user.email=test@example.org','-c','user.name=Demo','commit','-m',message]
 assert.equal(inChild('init','-b','main').status,0)
 fs.writeFileSync(path.join(modulePath,'tracked.txt'),'base')
 assert.equal(inChild('add','tracked.txt').status,0)
 assert.equal(inChild(...commit('base')).status,0)
 fs.writeFileSync(path.join(cwd,'.gitmodules'),'[submodule "fixture"]\n\tpath = private module\n\turl = ./fixture-only\n')
 assert.equal(run('git','add','--','.gitmodules',child).status,0)
 assert.equal(run('git',...commit('gitlink fixture')).status,0)
 assert.equal(run('git','config','submodule.fixture.ignore','all').status,0)
 assert.equal(call('export','--task','private snapshot note').status,0)
 assert.equal(call('import','--check','--require-current').status,0)
 fs.appendFileSync(path.join(modulePath,'tracked.txt'),' changed')
 assert.equal(run('git','status','--porcelain').out,'')
 const drift=call('import','--check','--json','--require-current')
 assert.equal(drift.status,3)
 assert.deepEqual(JSON.parse(drift.out),{
   version:1,status:'drift',changes:['working_tree'],unavailable:[]
 })
})

test('detect edits and newly staged content inside an already-dirty direct submodule',t=>{
 const {cwd,home,call,run}=setup(t)
 const child='fixture module'
 const modulePath=path.join(cwd,child)
 fs.mkdirSync(modulePath)
 const file=path.join(modulePath,'tracked.txt')
 const inChild=(...args)=>run('git','-C',child,...args)
 const commit=(message)=>['-c','user.email=test@example.org','-c','user.name=Demo','commit','-m',message]
 assert.equal(inChild('init','-b','main').status,0)
 fs.writeFileSync(file,'original')
 assert.equal(inChild('add','tracked.txt').status,0)
 assert.equal(inChild(...commit('base')).status,0)
 assert.equal(run('git','add','--',child).status,0)
 assert.equal(run('git',...commit('gitlink')).status,0)
 const check=()=>call('import','--check','--json','--require-current')
 const save=()=>assert.equal(call('export','--task','private fixture').status,0)
 const assertDrift=()=>{
   const result=check()
   assert.equal(result.status,3)
   assert.deepEqual(JSON.parse(result.out),{version:1,status:'drift',changes:['working_tree'],unavailable:[]})
 }
 fs.writeFileSync(file,'dirty before export')
 const parentStatus=run('git','status','--porcelain').out
 assert.match(parentStatus,/fixture module/)
 save()
 assert.equal(check().status,0)
 fs.appendFileSync(file,' and after export')
 assert.equal(run('git','status','--porcelain').out,parentStatus)
 assertDrift()

 assert.equal(inChild('add','tracked.txt').status,0)
 save()
 fs.appendFileSync(file,' and staged again')
 assert.equal(inChild('add','tracked.txt').status,0)
 assertDrift()

 save()
 const dir=path.join(home,'.agentshift')
 const snapshotFile=path.join(dir,fs.readdirSync(dir)[0])
 const old=JSON.parse(fs.readFileSync(snapshotFile,'utf8'))
 delete old.git.submoduleWorkStamp
 fs.writeFileSync(snapshotFile,JSON.stringify(old))
 assert.equal(check().status,1)
 const legacy=call('import','--check','--json')
 assert.equal(legacy.status,0)
 assert.deepEqual(JSON.parse(legacy.out).unavailable,['submodule_working_tree'])
})

test('JSON check returns stable codes without saved notes, file names or branch names',t=>{
 const {cwd,call,run}=setup(t)
 assert.equal(run('git','switch','-c','private-branch-name').status,0)
 const file=path.join(cwd,'private-work-file.txt')
 fs.writeFileSync(file,'private file content')
 assert.equal(call('export','--task','private snapshot note').status,0)
 const clean=call('import','--check','--json')
 assert.equal(clean.status,0)
 assert.deepEqual(JSON.parse(clean.out),{
   version:1,status:'no_drift_detected',changes:[],unavailable:[]
 })
 fs.appendFileSync(file,'more private content')
 const drift=call('import','--check','--json')
 assert.equal(drift.status,3)
 assert.deepEqual(JSON.parse(drift.out),{version:1,status:'drift',changes:['working_tree'],unavailable:[]})
 assert.doesNotMatch(drift.out,/private/)
 assert.equal(call('import','--check','--json','--to','codex').status,1)
 assert.equal(call('import','--json').status,1)
})

test('JSON check distinguishes an old snapshot from one with Git checks available',t=>{
 const {cwd,home,call}=setup(t)
 const missing=spawnSync(process.execPath,[cli,'import','--check','--json'],{
   cwd,env:{HOME:home,PATH:process.env.PATH},encoding:'utf8'
 })
 assert.equal(missing.status,1)
 assert.equal(missing.stdout,'')
 assert.match(missing.stderr,/Check failed/)
 assert.equal(call('export','--task','Keep this private').status,0)
 const dir=path.join(home,'.agentshift')
 const file=path.join(dir,fs.readdirSync(dir)[0])
 const stored=JSON.parse(fs.readFileSync(file,'utf8'))
 delete stored.git.indexStamp
 delete stored.git.indexBytesStamp
 delete stored.git.submoduleStamp
 fs.writeFileSync(file,JSON.stringify(stored))
 const old=call('import','--check','--json')
 assert.equal(old.status,0)
 assert.deepEqual(JSON.parse(old.out),{version:1,status:'no_drift_detected',changes:[],unavailable:['staged_changes','submodule_commits']})
})

test('handoff checks do not refresh the Git index on a stat-only tracked-file change',t=>{
 const {cwd,call,run}=setup(t)
 const tracked=path.join(cwd,'tracked.txt')
 fs.writeFileSync(tracked,'unchanged content\n')
 assert.equal(run('git','add','--','tracked.txt').status,0)
 assert.equal(run('git','-c','user.email=test@example.org','-c','user.name=Demo','commit','-m','fixture').status,0)
 assert.equal(call('export','--task','fixture only').status,0)
 const index=path.join(cwd,'.git','index')
 const before=fs.readFileSync(index)
 const beforeTime=fs.statSync(index,{bigint:true}).mtimeNs
 const changed=new Date('2024-01-01T00:00:00Z')
 fs.utimesSync(tracked,changed,changed)
 assert.equal(call('import','--check').status,0)
 assert.ok(fs.readFileSync(index).equals(before),'text check rewrote the Git index')
 assert.equal(fs.statSync(index,{bigint:true}).mtimeNs,beforeTime)
 assert.deepEqual(JSON.parse(call('import','--check','--json').out),{version:1,status:'no_drift_detected',changes:[],unavailable:[]})
 assert.ok(fs.readFileSync(index).equals(before),'JSON check rewrote the Git index')
 assert.equal(fs.statSync(index,{bigint:true}).mtimeNs,beforeTime)
 fs.writeFileSync(tracked,'real working tree change\n')
 const drift=call('import','--check','--json')
 assert.equal(drift.status,3)
 assert.deepEqual(JSON.parse(drift.out).changes,['working_tree'])
 assert.ok(fs.readFileSync(index).equals(before),'drift check rewrote the Git index')
 assert.equal(fs.statSync(index,{bigint:true}).mtimeNs,beforeTime)
})

test('require-current blocks stale or legacy handoffs before printing a prompt',t=>{
 const {cwd,home,call}=setup(t)
 const note='fixture handoff content'
 assert.equal(call('export','--task',note).status,0)
 assert.match(call('import','--require-current').out,/fixture handoff content/)
 fs.writeFileSync(path.join(cwd,'new-file.txt'),'changed')
 for(const to of [[],['--to','codex'],['--to','claude']]){
  const result=call('import','--require-current',...to)
  assert.equal(result.status,3)
  assert.match(result.out,/Git changed since export: working tree/)
  assert.doesNotMatch(result.out,/fixture handoff content|Send this prompt|new-file.txt/)
 }
 assert.match(call('import').out,/fixture handoff content/)
 assert.equal(call('export','--task',note).status,0)
 const dir=path.join(home,'.agentshift')
 const file=path.join(dir,fs.readdirSync(dir)[0])
 const old=JSON.parse(fs.readFileSync(file,'utf8'))
 delete old.git.submoduleStamp
 fs.writeFileSync(file,JSON.stringify(old))
 const result=call('import','--require-current')
 assert.equal(result.status,1)
 assert.match(result.out,/Snapshot lacks current Git checks/)
 assert.doesNotMatch(result.out,/fixture handoff content/)
})

test('strict check reports machine-readable drift without showing the handoff',t=>{
 const {cwd,home,call}=setup(t)
 const strict=['import','--check','--json','--require-current']
 const expected={version:1,status:'no_drift_detected',changes:[],unavailable:[]}
 const missing=call(...strict)
 assert.equal(missing.status,1)
 assert.match(missing.out,/^AgentShift · Check failed/)
 assert.equal(call('export','--task','private fixture note').status,0)
 const current=call(...strict)
 assert.equal(current.status,0)
 assert.deepEqual(JSON.parse(current.out),expected)
 const noJson=call('import','--check','--require-current')
 assert.equal(noJson.status,0)
 assert.equal(noJson.out.trim(),'No Git drift detected.')
 assert.equal(call(...strict,'--to','codex').status,1)

 const dir=path.join(home,'.agentshift')
 const file=path.join(dir,fs.readdirSync(dir)[0])
 const old=JSON.parse(fs.readFileSync(file,'utf8'))
 delete old.git.submoduleStamp
 delete old.git.operationStamp
 fs.writeFileSync(file,JSON.stringify(old))
 const incomplete=call(...strict)
 assert.equal(incomplete.status,1)
 assert.match(incomplete.out,/^AgentShift · Check failed/)
 assert.doesNotMatch(incomplete.out,/private fixture note|no_drift_detected/)
 assert.equal(call('import','--check','--json').status,0)
 for(const flags of [['--check','--require-current'],['--require-current']]){
   const human=call('import',...flags)
   assert.equal(human.status,1)
   assert.match(human.out,/Snapshot lacks current Git checks: submodule commits, Git operation\./)
   assert.match(human.out,/Run agentshift export again in this checkout/)
   assert.doesNotMatch(human.out,/private fixture note|No Git drift detected/)
 }

 fs.writeFileSync(path.join(cwd,'untracked-private-name'),'changed')
 const changed=call(...strict)
 assert.equal(changed.status,3)
 assert.deepEqual(JSON.parse(changed.out),{
   version:1,status:'drift',changes:['working_tree'],unavailable:['submodule_commits','git_operation']
 })
 assert.doesNotMatch(changed.out,/private fixture note|untracked-private-name/)
})

test('branch identity detects branch switches without exposing redacted names or confusing tags',t=>{
 const {cwd,home,call,run}=setup(t)
 fs.writeFileSync(path.join(cwd,'fixture.txt'),'test')
 assert.equal(run('git','add','fixture.txt').status,0)
 assert.equal(run('git','-c','user.email=fixture@example.com','-c','user.name=Fixture','commit','-m','base').status,0)
 const check=()=>call('import','--check','--json','--require-current')
 const save=()=>assert.equal(call('export','--task','synthetic test').status,0)
 const assertBranchDrift=()=>{
   const r=check()
   assert.equal(r.status,3)
   assert.deepEqual(JSON.parse(r.out),{version:1,status:'drift',changes:['branch'],unavailable:[]})
 }
 const first='sk-'+'a'.repeat(16), next='sk-'+'b'.repeat(16)
 assert.equal(run('git','switch','-c',first).status,0)
 save()
 assert.equal(run('git','tag',first).status,0)
 assert.equal(check().status,0)
 assert.equal(run('git','switch','-c',next).status,0)
 assertBranchDrift()
 assert.doesNotMatch(call('import').out,new RegExp(first+'|'+next))
 assert.equal(run('git','switch','-c','detached').status,0)
 save()
 assert.equal(run('git','switch','--detach').status,0)
 assertBranchDrift()

 save()
 const dir=path.join(home,'.agentshift')
 const f=path.join(dir,fs.readdirSync(dir)[0])
 const old=JSON.parse(fs.readFileSync(f,'utf8'))
 delete old.git.branchStamp
 fs.writeFileSync(f,JSON.stringify(old))
 assert.equal(check().status,1)
 assert.deepEqual(JSON.parse(call('import','--check','--json').out).unavailable,['branch'])
})


test('linked worktrees keep snapshots and drift private to each checkout',t=>{
 const {home,cwd,call,callFrom,run}=setup(t)
 const file='fixture.txt'
 const linked=path.join(home,'linked worktree with spaces')
 fs.writeFileSync(path.join(cwd,file),'base')
 assert.equal(run('git','add',file).status,0)
 assert.equal(run('git','-c','user.email=fixture@example.com','-c','user.name=Fixture','commit','-m','base').status,0)
 assert.equal(run('git','worktree','add','-b','linked-fixture',linked,'HEAD').status,0)
 const strict=['import','--check','--json','--require-current']
 const other=(...args)=>callFrom(linked,...args)
 assert.equal(call('export','--task','primary fixture handoff').status,0)
 assert.equal(other(...strict).status,1)
 const missing=other('import')
 assert.equal(missing.status,1)
 assert.match(missing.out,/No snapshot for this checkout/)
 assert.doesNotMatch(missing.out,/primary fixture handoff/)
 assert.equal(other('export','--task','linked fixture handoff').status,0)
 assert.match(other('import').out,/linked fixture handoff/)
 assert.doesNotMatch(other('import').out,/primary fixture handoff/)
 fs.appendFileSync(path.join(linked,file),'\nchanged')
 assert.equal(call(...strict).status,0)
 const changed=other(...strict)
 assert.equal(changed.status,3)
 assert.deepEqual(JSON.parse(changed.out),{version:1,status:'drift',changes:['working_tree'],unavailable:[]})
 assert.doesNotMatch(changed.out,/fixture\.txt|fixture handoff|linked worktree/)
 assert.equal(other('clear').status,0)
 assert.equal(other(...strict).status,1)
 assert.equal(call(...strict).status,0)
 assert.match(call('import').out,/primary fixture handoff/)
})

test('staging the same blob under distinct non-UTF-8 names reports staged drift',{skip:process.platform==='win32'},t=>{
 const {home,cwd,call,run}=setup(t)
 const env={HOME:home,PATH:process.env.PATH}
 const add=spawnSync('git',['hash-object','-w','--stdin'],{cwd,env,input:'same staged blob',encoding:'utf8'})
 assert.equal(add.status,0)
 const oid=add.stdout.trim()
 const zero='0'.repeat(oid.length)
 const prefix='local-fixture-'
 const probe=Buffer.concat([Buffer.from(cwd+'/'+prefix),Buffer.from([0xff])])
 try {fs.writeFileSync(probe,'probe');fs.unlinkSync(probe)}
 catch(error) {
   if(error.code!=='EILSEQ') throw error
   t.skip('This filesystem rejects non-UTF-8 filenames')
   return
 }
 const rec=(mode,sha,byte)=>Buffer.concat([Buffer.from(mode+' '+sha+'\t'+prefix),Buffer.from([byte,0])])
 const stage=(...records)=>spawnSync('git',['update-index','-z','--index-info'],{cwd,env,input:Buffer.concat(records),encoding:'utf8'})
 const raw=()=>spawnSync('git',['diff','--cached','--raw','--no-abbrev','--no-renames','-z'],{cwd,env}).stdout
 assert.equal(stage(rec('100644',oid,0xfe)).status,0)
 const old=raw()
 assert.equal(call('export','--task','private fixture').status,0)
 assert.equal(stage(rec('0',zero,0xfe),rec('100644',oid,0xff)).status,0)
 const now=raw()
 assert.notDeepEqual(now,old)
 assert.equal(now.toString('utf8'),old.toString('utf8'),'legacy UTF-8 comparison collapses the paths')
 const check=(...opts)=>call('import','--check','--json',...opts)
 const drift=check('--require-current')
 assert.equal(drift.status,3)
 assert.deepEqual(JSON.parse(drift.out),{version:1,status:'drift',changes:['staged_changes','working_tree'],unavailable:[]})
 assert.doesNotMatch(drift.out,/local-fixture|private fixture/)
 const dir=path.join(home,'.agentshift'), file=path.join(dir,fs.readdirSync(dir)[0])
 const saved=JSON.parse(fs.readFileSync(file,'utf8'))
 delete saved.git.indexBytesStamp
 fs.writeFileSync(file,JSON.stringify(saved))
 const legacy=check('--require-current')
 assert.equal(legacy.status,3)
 assert.deepEqual(JSON.parse(legacy.out),{version:1,status:'drift',changes:['working_tree'],unavailable:['staged_changes']})
 assert.equal(stage(rec('0',zero,0xff),rec('100644',oid,0xfe)).status,0)
 assert.equal(check('--require-current').status,1)
 assert.deepEqual(JSON.parse(check().out).unavailable,['staged_changes'])
})

test('nested submodule edits are detected even when already dirty and hidden by parent Git',t=>{
 const {cwd,home,call,run}=setup(t)
 const child='child root',leaf=child+'/nested module';
 fs.mkdirSync(path.join(cwd,leaf),{recursive:true})
 const gitAt=(dir,...args)=>run('git','-C',dir,...args)
 const commit=(dir,msg)=>assert.equal(gitAt(dir,'-c','user.email=fixture@example.org','-c','user.name=Fixture','commit','-m',msg).status,0)
 for(const dir of [child,leaf]) assert.equal(gitAt(dir,'init','-b','main').status,0)
 const file=path.join(cwd,leaf,'file.txt')
 fs.writeFileSync(file,'base')
 assert.equal(gitAt(leaf,'add','file.txt').status,0)
 commit(leaf,'leaf')
 fs.writeFileSync(path.join(cwd,child,'.gitmodules'),'[submodule "fixture"]\n\tpath = nested module\n\turl = ./fixture-only\n\tignore = all\n')
 assert.equal(gitAt(child,'add','--','.gitmodules','nested module').status,0)
 commit(child,'child')
 assert.equal(gitAt('.','add','--',child).status,0)
 commit('.','root')
 fs.appendFileSync(file,' already dirty')
 const check=()=>call('import','--check','--json','--require-current')
 const save=()=>assert.equal(call('export','--task','private fixture').status,0)
 const expectNested=({allowParentStatus=false}={})=>{
   const r=check()
   assert.equal(r.status,3)
   const result=JSON.parse(r.out)
   if(allowParentStatus) result.changes=result.changes.filter(code=>code!=='working_tree')
   assert.deepEqual(result,{version:1,status:'drift',changes:['nested_submodules'],unavailable:[]})
 }
 save()
 assert.equal(check().status,0)
 const before=gitAt('.','status','--porcelain','--ignore-submodules=none').out
 fs.appendFileSync(file,' changed')
 assert.equal(gitAt('.','status','--porcelain','--ignore-submodules=none').out,before)
 expectNested()

 assert.equal(gitAt(leaf,'add','file.txt').status,0)
 save()
 commit(leaf,'new revision')
 expectNested()

 save()
 const newHead=gitAt(leaf,'rev-parse','HEAD').out.trim()
 assert.match(newHead,/^[a-f0-9]{40}$/)
 assert.equal(gitAt(child,'update-index','--cacheinfo','160000,'+newHead+',nested module').status,0)
 expectNested({allowParentStatus:true})

 save()
 const p=path.join(home,'.agentshift',fs.readdirSync(path.join(home,'.agentshift'))[0])
 const old=JSON.parse(fs.readFileSync(p,'utf8'))
 delete old.git.nestedSubmoduleStamp
 fs.writeFileSync(p,JSON.stringify(old))
 assert.deepEqual(JSON.parse(call('import','--check','--json').out).unavailable,['nested_submodules'])
 assert.equal(check().status,1)
})

test('changing an unresolved index stage reports drift without changing the working file',t=>{
 const {cwd,home,call,run}=setup(t)
 const file=path.join(cwd,'private-conflicted-file')
 fs.writeFileSync(file,'common ancestor')
 assert.equal(run('git','add','--','private-conflicted-file').status,0)
 assert.equal(run('git','-c','user.email=fixture@example.org','-c','user.name=Fixture','commit','-m','base').status,0)
 const oid=text=>{
   const temp=path.join(home,'blob')
   fs.writeFileSync(temp,text)
   const result=run('git','hash-object','-w',temp)
   assert.equal(result.status,0)
   return result.out.trim()
 }
 const [base,ours,theirs,replacement]=['common ancestor','ours','theirs','other theirs'].map(oid)
 const stage=(stage3)=>{
   const data='0 '+base.replace(/./g,'0')+'\tprivate-conflicted-file\n'+[base,ours,stage3].map((id,i)=>'100644 '+id+' '+(i+1)+'\tprivate-conflicted-file\n').join('')
   const z=spawnSync('git',['update-index','--index-info'],{cwd,input:data,env:{HOME:home,PATH:process.env.PATH},encoding:'utf8'})
   assert.equal(z.status,0,z.stderr)
 }
 stage(theirs)
 const status=run('git','status','--porcelain').out
 const raw=run('git','diff','--cached','--raw','--no-abbrev').out
 assert.match(status,/UU private-conflicted-file/)
 assert.equal(call('export','--task','private handoff').status,0)
 const check=()=>call('import','--check','--json','--require-current')
 assert.equal(check().status,0)
 stage(replacement)
 assert.equal(fs.readFileSync(file,'utf8'),'common ancestor')
 assert.equal(run('git','status','--porcelain').out,status)
 assert.equal(run('git','diff','--cached','--raw','--no-abbrev').out,raw)
 const drift=check()
 assert.equal(drift.status,3)
 assert.deepEqual(JSON.parse(drift.out),{version:1,status:'drift',changes:['staged_changes'],unavailable:[]})
 assert.doesNotMatch(drift.out,/private-conflicted-file|private handoff/)
 assert.equal(call('export','--task','private handoff').status,0)
 const dir=path.join(home,'.agentshift')
 const snapshotFile=path.join(dir,fs.readdirSync(dir)[0])
 const saved=JSON.parse(fs.readFileSync(snapshotFile,'utf8'))
 delete saved.git.conflictStamp
 fs.writeFileSync(snapshotFile,JSON.stringify(saved))
 assert.equal(check().status,1)
 assert.deepEqual(JSON.parse(call('import','--check','--json').out).unavailable,['conflict_stages'])
})

test('a pending merge changes the handoff even when HEAD and the working tree stay fixed',t=>{
 const {home,cwd,run,call}=setup(t)
 const commit=name=>run('git','-c','user.name=Test','-c','user.email=test@example.org','commit','--allow-empty','-m',name)
 assert.equal(commit('base').status,0)
 assert.equal(run('git','switch','-c','fixture-side').status,0)
 assert.equal(commit('side').status,0)
 assert.equal(run('git','switch','main').status,0)
 assert.equal(commit('main').status,0)
 const head=run('git','rev-parse','HEAD').out
 const check=()=>call('import','--check','--json','--require-current')
 assert.equal(call('export','--task','private operation note').status,0)
 assert.equal(check().status,0)
 assert.equal(run('git','-c','user.name=Test','-c','user.email=test@example.org','merge','--no-ff','--no-commit','fixture-side').status,0)
 assert.equal(run('git','rev-parse','HEAD').out,head)
 assert.equal(run('git','status','--porcelain').out,'')
 const marker=path.join(cwd,'.git','MERGE_HEAD'),before=fs.readFileSync(marker,'utf8')
 const drift=check()
 assert.equal(drift.status,3)
 assert.deepEqual(JSON.parse(drift.out),{version:1,status:'drift',changes:['git_operation'],unavailable:[]})
 assert.doesNotMatch(drift.out,/private operation note|fixture-side|[a-f0-9]{40}/)
 assert.equal(fs.readFileSync(marker,'utf8'),before)
 assert.equal(call('export','--task','private operation note').status,0)
 assert.equal(check().status,0)
 assert.equal(run('git','merge','--abort').status,0)
 assert.equal(check().status,3)
 const dir=path.join(home,'.agentshift'),file=path.join(dir,fs.readdirSync(dir)[0])
 const legacy=JSON.parse(fs.readFileSync(file,'utf8'))
 delete legacy.git.operationStamp
 fs.writeFileSync(file,JSON.stringify(legacy))
 assert.equal(check().status,1)
 assert.deepEqual(JSON.parse(call('import','--check','--json').out).unavailable,['git_operation'])
})

test('the CLI version and help banner match the shipped package',t=>{
 const {call}=setup(t)
 const {version}=JSON.parse(fs.readFileSync(new URL('./package.json',import.meta.url),'utf8'))
 assert.equal(call('--version').out.trim(),version)
 assert.ok(call('--help').out.startsWith('AgentShift '+version+' ·'))
})
