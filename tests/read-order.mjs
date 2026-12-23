import {DatabaseSync} from 'node:sqlite'
import {randomUUID} from 'node:crypto'
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
if(!process.env.SK_ORDER_FIXTURE){
 const home=fs.mkdtempSync(process.cwd()+'/work/lab-order-')
 const child=spawnSync(process.execPath,['--no-warnings',process.argv[1]],{stdio:'inherit',env:{HOME:home,SK_ORDER_FIXTURE:'yes'}})
 fs.rmSync(home,{recursive:true,force:true})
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
go('/c/'+top)
assert.equal(pos(id),4)
notice(id,turn)
assert.equal(get(id),'unread')
go('/local/'+id); assert.equal(get(id),'idle')
go('/c/'+other);let after=get(id)
console.log('after reading and leaving, receipt still pending:',after)
state.exec('update thread_read_receipts set first_unread_turn=null')
go('/local/'+id);assert.equal(get(id),'idle')
go('/c/'+other);let stale=get(id)
console.log('after read receipt, stale notification:',stale)
const activity=(host,id,t)=>set('thread-user-activity-times-v1',{[JSON.stringify([host,id])]:t},scope)
activity('local',id,(base+1080)*1000)
const second=pos(id)
activity('local',id,now)
const first=pos(id)
console.log('sent before newer Work completion, then queued another message:',second,first)
assert.deepEqual([after,stale,second,first],['idle','idle',2,1])
go('/local/'+id);assert.equal(get(id),'idle')
go('/c/'+other)
hist.prepare('insert into thread_turns values(?,?,?,?)').run('inProgress',now/1000,id,2)
assert.equal(get(id),'working')
hist.exec("update thread_turns set status='completed'")
const next=randomUUID()
state.prepare('update thread_read_receipts set first_unread_turn=?,last_published_turn=?').run(next,next)
notice(id,next);assert.equal(get(id),'unread')
go('/local/'+id);assert.equal(get(id),'idle')
go('/c/'+other);assert.equal(get(id),'idle')
go('/local/'+id);assert.equal(get(id),'idle')
go('/c/'+other);assert.equal(get(id,false),'idle')
console.log('PASS next turn, repeated switch, app loses focus')
for(const [i,thread] of [top,normal,third].entries()){
 const path=(i===2?'/local/':'/c/')+thread
 if(i===2)set('electron-thread-read-state-v1',{unreadByIdentity:{x:{[remote+':abc']:[thread]}}})
 else db.prepare('update local_thread_catalog set chatgpt_async_status=4 where thread_id=?').run(thread)
 assert.equal(get(thread),'unread')
 go(path);assert.equal(get(thread),'idle')
 go('/c/'+other);assert.equal(get(thread),'idle')
}
console.log('PASS sticky async and remote unread cleared separately')
const old=Array.from({length:17},(_,i)=>add('local',base-10-i)).at(-1)
now+=200
activity(remote,old,now);assert.equal(pos(old),0)
activity('local',old,now);assert.equal(pos(old),1)
db.prepare('update local_thread_catalog set missing_candidate=1 where thread_id=?').run(old)
assert.equal(pos(old),0)
db.prepare('delete from local_thread_catalog where thread_id=?').run(old)
assert.equal(pos(old),0)
db.prepare("insert into active_chat_turns values('a','u',?,?)").run(now,id)
assert.equal(pos(id),1)
console.log('PASS older than 12, host isolation, archive, active turn ordering')
db.exec("delete from active_chat_turns")
const {Lights,lighting,color}=await import('../bridge/device.mjs')
const workEvent=(what,thread)=>c.hints.parse(new Date(now).toISOString()+' info [browser-session-registry] IAB_LIFECYCLE '+what+' local Work session route conversationId='+thread+' windowId=1')
const existing=add(chat,base-600,'tpp')
for(let i=0;i<14;i++)add(chat,base-100-i)
go('/c/'+existing)
workEvent('prepared',existing)
assert.equal(pos(existing),1)
assert.equal(get(existing),'working')
assert.equal(read()[0].selected,true)
assert.deepEqual(lighting(read(),1)[0],{color:color.working,effect:4,brightness:1,speed:0.4})
go('/c/'+other);assert.equal(get(existing),'working')
const beforeLocal=get(id)
workEvent('prepared',id)
assert.equal(get(id),beforeLocal)
workEvent('prepared',randomUUID())
assert.equal(pos(existing),1)
db.prepare('update local_thread_catalog set source_recency_at=? where thread_id=?').run(now/1000,existing)
workEvent('canceled',existing)
assert.equal(get(existing),'unread')
go('/c/'+existing);assert.equal(get(existing),'idle')
workEvent('prepared',existing)
assert.equal(get(existing),'working')
now+=200
c.hints.parse(new Date(now).toISOString()+' info [electron-message-handler] chatgpt_conversation_refetch_completed conversationId='+existing+' currentNodeApplied=true statusAfter=idle')
assert.notEqual(get(existing),'working')
now+=300;workEvent('prepared',existing)
assert.equal(get(existing),'working')
now+=3600001
assert.notEqual(get(existing),'working')
console.log('PASS existing Work UUID, foreground pulse selection, stale turn, background completion, missing cancellation, timeout and host isolation')
c.close()

const l=new Lights(),records=[]
l.sent=lighting([{status:'unread'},{status:'working',selected:true}],1).map(x=>JSON.stringify(x))
await l.apply({setKeyLighting:async r=>{records.push(r);return {applied:true}}},1,lighting([{status:'working'},{status:'idle',selected:true}],1),()=>true,()=>true,true)
assert.equal(records[0].identifier,'sixkeys.v2.agent.1')
assert.equal(records[0].color,color.working)
console.log('PASS stale green cleared first when a simultaneous reorder moves selection')
