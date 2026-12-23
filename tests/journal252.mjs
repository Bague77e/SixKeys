import {DatabaseSync} from 'node:sqlite'
import {randomUUID} from 'node:crypto'
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
if(!process.env.SK_ORDER_FIXTURE){
 const home=fs.mkdtempSync(process.cwd()+'/work/lab-order-')
 const child=spawnSync(process.execPath,['--no-warnings',process.argv[1]],{stdio:'inherit',env:{HOME:home,SK_ORDER_FIXTURE:'yes'}})
 process.exit(child.status??1)
}
const home=process.env.HOME
assert(home.startsWith(process.cwd()+'/work/lab-order-'))
const {Catalog}=await import('../bridge/state.mjs')
const dir=home+'/.codex/'
fs.mkdirSync(dir+'sqlite',{recursive:true})
const g=new DatabaseSync(dir+'.codex-global-state.sqlite'),db=new DatabaseSync(dir+'sqlite/codex.db')
const hist=new DatabaseSync(dir+'thread_history_1.sqlite'),state=new DatabaseSync(dir+'state_5.sqlite')
g.exec('create table settings(scope,key,value,primary key(scope,key))')
const set=(key,val,scope='global')=>g.prepare('insert or replace into settings values(?,?,?)').run(scope,key,JSON.stringify(val))
const owner='1'.repeat(64),scope='electron-owner-atoms:'+owner
set('electron-renderer-content-owner',owner)
set('space-page-pin-projection-owners-v1',{a:'u'},scope)
db.exec('create table local_thread_catalog(thread_id,host_id,source_kind,source_recency_at,source_updated_at,chatgpt_async_status,conversation_origin,display_title,missing_candidate,thread_source,source_created_at); create table active_chat_turns(account_id,user_id,observed_at_ms,thread_id)')
hist.exec('create table thread_turns(status,started_at,thread_id,rollout_ordinal)')
state.exec('create table thread_read_receipts(first_unread_turn,thread_id,last_published_turn)')
const remote='remote-control:env_lab',chat='chatgpt:a:u'
set('electron-account-remote-preference:remote-connection-auto-connect-by-host-id:'+owner,{[remote]:true})
const add=(host,time,origin=null)=>{
 const id=randomUUID()
 db.prepare('insert into local_thread_catalog values(?,?,?,?,?,?,?,?,?,?,?)').run(id,host,host===chat?'chatgpt':'vscode',time,time,null,origin,'same',0,null,time)
 return id
}
let now=Date.now()
Date.now=()=>now
const base=now/1000-2000,top=add(chat,base+1100,'tpp'),other=add(chat,base+300,'tpp'),third=add(remote,base+150),id=add('local',base),turn=randomUUID()
const normal=add(chat,base-500)
hist.prepare('insert into thread_turns values(?,?,?,?)').run('completed',base,id,1)
state.prepare('insert into thread_read_receipts values(?,?,?)').run(turn,id,turn)
const c=new Catalog()
const read=(focus=true)=>c.read(focus).slots
const get=(id,focus=true)=>read(focus).find(x=>x.id===id)?.status
const go=path=>{now+=250;set('desktop-last-route-v1',path,scope)}
const notice=(id,turn)=>{
 c.hints.parse(new Date(now).toISOString()+' info [electron-message-handler] [desktop-notifications] received turn-complete conversationId='+id+' turnId='+turn)
 now+=15
 c.hints.parse(new Date(now).toISOString()+' info [electron-message-handler] [desktop-notifications] show notification conversationId='+id+' kind=turn-complete')
}
const pos=id=>read().findIndex(x=>x.id===id)+1
c.restoreCompletions();go('/c/'+other)
db.prepare('update local_thread_catalog set chatgpt_async_status=3 where thread_id=?').run(top)
assert.equal(get(top),'working')
db.prepare('update local_thread_catalog set chatgpt_async_status=null where thread_id=?').run(top)
assert.equal(get(top),'unread')
const point=[...c.completions.values()]
assert.equal(point.length,2)
assert(!JSON.stringify(point).includes(top))
const value=x=>x.read(true).slots.find(r=>r.id===top)?.status
const reopen=point=>{const x=new Catalog();x.restoreCompletions(point);return x}
for(const ms of [6000,600001,1800001,86400000]){
 now+=ms;assert.equal(value(c),'unread')
 const x=reopen(point)
 assert.equal(value(x),'unread')
 x.close()
}
const restarted=reopen(point)
assert.equal(value(restarted),'unread')
go('/c/'+third)
assert.equal(value(restarted),'unread')
go('/c/'+top)
assert.equal(restarted.read(false).slots.find(r=>r.id===top).status,'unread')
assert.equal(value(restarted),'idle')
go('/c/'+other)
assert.equal(value(restarted),'idle')
const viewed=reopen([...restarted.completions.values()])
assert.equal(value(viewed),'idle')
db.prepare('update local_thread_catalog set chatgpt_async_status=3 where thread_id=?').run(top)
assert.equal(value(viewed),'working')
db.prepare('update local_thread_catalog set chatgpt_async_status=null where thread_id=?').run(top)
assert.equal(value(viewed),'unread')
viewed.close()
const fresh=reopen(point)
db.prepare('update local_thread_catalog set source_updated_at=source_updated_at+10 where thread_id=?').run(top)
assert.equal(value(fresh),'idle')
fresh.close()
restarted.close();c.close()
console.log('PASS background Work stays green simulated 6s/10min/30min/day, restart, unrelated route, unfocused, view, leave, restart, next turn, stale version rejected')
