// Replay desktop state transitions with fictional chats and an isolated home.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {pathToFileURL} from 'node:url'
if(!process.env.SK_CHAT_FIXTURE){
  const home=fs.mkdtempSync(process.cwd()+'/work/lab-chat-')
  const r=spawnSync(process.execPath,['--no-warnings',process.argv[1]],{stdio:'inherit',env:{HOME:home,SK_CHAT_FIXTURE:'1',TEST_BRIDGE:process.env.TEST_BRIDGE||''}})
  fs.rmSync(home,{recursive:true,force:true})
  process.exit(r.status??1)
}
const home=process.env.HOME
assert(home.startsWith(process.cwd()+'/work/lab-chat-'))
const base=process.env.TEST_BRIDGE?pathToFileURL(process.env.TEST_BRIDGE):new URL('../bridge/service.mjs',import.meta.url)
const {Catalog,route}=await import(new URL('./state.mjs',base))
const {Lights,lighting,color}=await import(new URL('./device.mjs',base))
const dir=home+'/.codex/'
fs.mkdirSync(dir+'sqlite',{recursive:true})
const open=name=>new DatabaseSync(dir+name)
const g=open('.codex-global-state.sqlite'),db=open('sqlite/codex.db')
const hist=open('thread_history_1.sqlite'),state=open('state_5.sqlite')
g.exec('create table settings(scope,key,value,primary key(scope,key))')
db.exec('create table local_thread_catalog(thread_id,host_id,source_kind,source_recency_at,source_updated_at,chatgpt_async_status,conversation_origin,display_title,missing_candidate,thread_source,source_created_at); create table active_chat_turns(account_id,user_id,observed_at_ms,thread_id)')
hist.exec('create table thread_turns(status,started_at,thread_id,rollout_ordinal)')
state.exec('create table thread_read_receipts(first_unread_turn,last_published_turn,thread_id)')
const owner='b'.repeat(64),scope='electron-owner-atoms:'+owner,host='chatgpt:a:u'
const set=(k,v,s=scope)=>g.prepare('insert or replace into settings values(?,?,?)').run(s,k,JSON.stringify(v))
set('electron-renderer-content-owner',owner,'global')
set('space-page-pin-projection-owners-v1',{a:'u'})
let now=Date.now()
Date.now=()=>now
const before=now-45000
const add=(id,t,origin=null,h=host)=>db.prepare('insert into local_thread_catalog values(?,?,?,?,?,?,?,?,?,?,?)').run(id,h,h===host?'chatgpt':'vscode',t/1000,t/1000,null,origin,'Fictional chat',0,null,t/1000)
const work=randomUUID(),chat=randomUUID(),local=randomUUID(),outside=randomUUID()
add(work,before,'tpp');add(chat,before+15000);add(local,before-1000,null,'local');add(outside,before-8000)
const c=new Catalog()
const read=()=>c.read(true).slots
const go=id=>set('desktop-last-route-v1','/c/'+id)
const get=id=>read().find(s=>s.id===id)
const emit=line=>c.hints.parse(new Date(now).toISOString()+' info [electron-message-handler] '+line)
const change=(id,mode)=>emit('chatgpt_conversation_refetch_completed conversationId='+id+' currentNodeApplied=true statusAfter='+mode)
const entry=(id,when=now,user='u',a='a')=>[JSON.stringify([JSON.stringify([user,a]),id]),{expiresAtMs:when+14400000,token:'fictional-secret'}]
const marks=(...pairs)=>set('chatgpt-conversation-resume-tokens-v1',Object.fromEntries(pairs))
const pulse=id=>{
  const slots=read()
  assert.equal(slots[0].id,id)
  assert.equal(slots[0].status,'working')
  assert.deepEqual(lighting(slots,1)[0],{color:color.working,effect:4,brightness:1,speed:0.4})
  assert.equal(route(slots[0]),'https://chatgpt.com/c/'+id)
  assert(!JSON.stringify(slots).includes('fictional-secret'))
}
go(work)
assert.equal(get(work).status,'idle')
const first=entry(work)
marks(first)
pulse(work)
now+=203000
pulse(work)
go(chat)
assert.equal(lighting(read(),1)[0].effect,1)
now+=100
change(work,'idle')
assert.equal(get(work).status,'unread')
go(work);assert.equal(get(work).status,'idle')
console.log('PASS existing Work follow-up before delayed catalog sync, 203 s gap, completion while away')
now+=2000
go(chat)
const second=entry(chat)
marks(first,second)
pulse(chat)
assert.equal(get(work).status,'idle')
now+=1300
change(chat,'idle')
assert.equal(get(chat).status,'unread')
now+=4100
assert.equal(get(chat).status,'idle')
now+=300
const next=entry(chat)
marks(first,next)
pulse(chat)
now+=200
db.prepare('update local_thread_catalog set source_updated_at=?,source_recency_at=? where thread_id=?').run(now/1000,now/1000,chat)
now+=5000
read()
now+=4200
assert.equal(get(chat).status,'idle')
const reopened=new Catalog()
assert.equal(reopened.read().slots.find(x=>x.id===chat).status,'idle')
reopened.close()
console.log('PASS ordinary ChatGPT follow-ups, viewed completion, catalog-only completion, no relight on restart')
go(outside)
for(const e of [entry(outside,now,'someone'),entry(outside,now,'u','other'),entry(outside,now-700000),entry(outside,now+120000),entry(randomUUID()),entry(local),['{}',{}]]){
  marks(e)
  assert(!read().some(x=>x.status==='working'))
}
const field='chatgpt-conversation-resume-tokens-v1'
g.prepare('update settings set value=? where key=?').run('{',field)
assert.equal(get(outside).status,'idle')
marks()
console.log('PASS account, local host, expired, future, unrelated, missing and malformed metadata isolation')
now+=200
go(chat)
db.prepare('insert into active_chat_turns values(?,?,?,?)').run('a','u',now,chat)
pulse(chat)
db.exec('delete from active_chat_turns')
now+=1000
emit('chatgpt_conversation_refetch_started conversationId='+chat+' statusBefore=streaming')
pulse(chat)
now+=500
change(chat,'idle')
now+=200
go(outside)
const third=entry(outside)
marks(third)
pulse(outside)
now+=200
emit('[desktop-notifications] show notification conversationId='+outside+' kind=approval')
assert.equal(get(outside).status,'attention')
now+=200
change(outside,'error')
assert.equal(get(outside).status,'error')
now+=200
marks(entry(outside))
pulse(outside)
now+=300
emit('IAB_LIFECYCLE canceled local Work session route conversationId='+outside)
assert.notEqual(get(outside).status,'working')
console.log('PASS active turn, streaming, attention, error, immediate retry and cancel')
marks()
const temp='local-chatgpt:'+randomUUID(),alias='client-new-thread:'+randomUUID(),created=randomUUID()
now+=2000
set('desktop-last-route-v1','/c/'+temp)
emit('IAB_LIFECYCLE received browser sidebar owner sync conversationId='+alias+' ownerRoutePath=/c/'+temp)
const pending=read()[0]
assert.equal(pending.status,'working')
assert.equal(pending.pending,true)
assert.equal(route(pending),null)
now+=200
set('client-thread-bindings-v1',{[temp]:created})
pulse(created)
assert(!read().some(x=>x.id===temp))
now+=100
add(created,now)
db.prepare('insert into active_chat_turns values(?,?,?,?)').run('a','u',now,created)
pulse(created)
db.exec('delete from active_chat_turns')
assert.equal(read().filter(x=>x.id===created).length,1)
console.log('PASS ordinary chat before server ID, correct link after binding, one key after catalog sync')
// Selection follows the conversation, including while a seventh slot
// displaces the last key during a simultaneous Work launch.
now+=12000
const stable=Array.from({length:6},()=>randomUUID())
for(const [i,id] of stable.entries())add(id,now-i*100)
go(stable[4])
assert.equal(read()[4].selected,true)
now+=1000
const inserted='local-chatgpt:'+randomUUID()
emit('IAB_LIFECYCLE prepared local Work session route conversationId='+inserted)
const moved=read()
assert.equal(moved.length,6)
assert.equal(moved[0].status,'working')
assert.equal(moved[5].id,stable[4])
assert.equal(moved[5].selected,true)
assert.equal(lighting(moved,1)[5].effect,4)
assert.equal(lighting(moved,1)[4].effect,1)
assert.equal(route(moved[5]),'https://chatgpt.com/c/'+stable[4])
go(stable[5])
assert(!read().some(s=>s.selected))
now+=500
emit('IAB_LIFECYCLE canceled local Work session route conversationId='+inserted)
assert.equal(get(stable[5]).selected,true)
console.log('PASS new Work chat during switching moves the pulse to the correct key or out of the six slots')
now+=60000
go(work)
change(work,'idle')
db.prepare("update local_thread_catalog set source_recency_at=?,source_updated_at=? where thread_id=?").run(now/1000,now/1000,work)
const longStart=now+22000
marks(entry(work,longStart))
c.hints.running.set(work,now-4000000)
now=longStart+665000
pulse(work)
change(work,'idle')
assert.notEqual(get(work).status,'working')
now+=5000
marks(entry(work))
pulse(work)
now+=3600001
assert.notEqual(get(work).status,'working')
console.log('PASS long Work follow-up, old route, newer completion and bounded fallback')
// A new Work session is prepared on a local route but the renderer reports
// completion on its server ID. There need not be a local cancellation.
const prepared=key=>emit('IAB_LIFECYCLE prepared local Work session route conversationId='+key)
const fresh='local-chatgpt:'+randomUUID(),bound=randomUUID(),other=randomUUID()
now+=3000
go(fresh);prepared(fresh)
assert.equal(read()[0].status,'working')
now+=250
set('client-thread-bindings-v1',{[fresh]:bound})
add(bound,now,'tpp')
pulse(bound)
now+=3000
add(other,now,'tpp');go(other)
assert.equal(read()[1].id,bound)
change(other,'idle')
assert.equal(get(bound).status,'working')
now+=1000
change(bound,'idle')
assert.equal(get(bound).status,'unread')
assert.equal(lighting(read(),1)[1].color,color.unread)
go(bound)
assert.equal(get(bound).status,'idle')
now+=10000
assert.equal(get(bound).status,'idle')
marks(entry(bound))
pulse(bound)
now+=1000
change(bound,'idle')
now+=5000
read()
now+=4100
assert.equal(get(bound).status,'idle')
marks()
now+=500
prepared(bound)
pulse(bound)
now+=1000
change(bound,'error')
assert.equal(get(bound).status,'error')
console.log('PASS bound Work route: second key clears blue, view clears green, repeat turn and error')

const via='local-chatgpt:'+randomUUID(),clientKey='client-new-thread:'+randomUUID(),server=randomUUID()
now+=5000
add(server,now,'tpp')
emit('IAB_LIFECYCLE received browser sidebar owner sync conversationId='+clientKey+' ownerRoutePath=/c/'+via)
prepared(via)
emit('IAB_LIFECYCLE reassigned browser use route sourceConversationId='+via+' targetConversationId='+clientKey)
emit('IAB_LIFECYCLE received browser sidebar owner sync conversationId='+clientKey+' ownerRoutePath=/c/'+server)
assert.equal(get(server).status,'working')
now+=2000
go(other);assert.equal(get(server).selected,false)
now+=1000
emit('[desktop-notifications] received turn-complete conversationId='+server+' turnId='+randomUUID())
assert.equal(get(server).status,'unread')
go(server);assert.equal(get(server).status,'idle')
now+=300
prepared(via)
pulse(server)
now+=750
emit('IAB_LIFECYCLE canceled local Work session route conversationId='+server)
assert.notEqual(get(server).status,'working')
console.log('PASS Work alias without binding, server completion, fresh preparation and server cancellation')
// Completion may arrive before the first catalog row or before the binding.
const delayed='local-chatgpt:'+randomUUID(),late=randomUUID()
now+=5500
go(delayed);prepared(delayed);read()
now+=200
change(late,'idle')
now+=150
set('client-thread-bindings-v1',{[delayed]:late})
assert.equal(get(late).status,'unread')
now+=4500
add(late,now,'tpp')
go(late)
assert.equal(get(late).status,'idle')
now+=1000
prepared(delayed)
pulse(late)
now+=300
change(late,'idle')
db.prepare('insert into active_chat_turns values(?,?,?,?)').run('a','u',now+1,late)
assert.equal(get(late).status,'working')
db.exec('delete from active_chat_turns')
assert.notEqual(get(late).status,'working')
console.log('PASS completion before binding/catalog, same chat restarted, active turn preserved')
const patterns=lighting(['working','unread','attention','error','idle','off'].map(status=>({status})),1)
assert.deepEqual(patterns.map(x=>x.color),[3166206,65356,0xff6d00,0xff0033,0xffffff,0])
assert(lighting(read(),0).every(x=>!x.color&&!x.effect))
for(const usb of [false,true]){
  const lights=new Lights()
  lights.usb=usb
  await lights.apply({setKeyLighting:async()=>({applied:true})},1,patterns,()=>true,()=>true,true)
  assert.equal(lights.nextAt-now,usb?175:255)
}
console.log('PASS six lighting states, lights off and independent USB/BLE rate limits')
c.close();for(const x of [g,db,hist,state])x.close()
