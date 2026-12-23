import {Hints} from '../bridge/state.mjs'
import {Lights,lighting,color} from '../bridge/device.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const h=new Hints(),now=Date.now()
h.protectPress(now)
assert.equal(h.available(now+61),false)
assert.equal(h.available(now+159),false)
assert.equal(h.available(now+161),true)
const dir=fs.mkdtempSync('work/test-busy-')
h.inputFile=dir+'/mock.log'
const local=t=>new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,23).replace('T',' ')
const log=(m,n,t=now)=>fs.appendFileSync(h.inputFile,'['+local(t)+'] [info] |wl_rpc_client|    '+m+', id: '+n+'\n')
const native=(m,t)=>h.parse(new Date(t).toISOString()+' info [CodexMicroService] args=["'+m+', id:",55,"method:","v.oai.thstatus"]')
native('Sending RPC call',now)
log('Sending RPC call',42)
h.inputTick()
assert(!h.available(now+200))
native('Received answer',now+200)
assert(!h.available(now+300))
log('Received answer',42,now+305)
h.inputTick()
assert(!h.available(now+322))
assert(h.available(now+326))
log('Sending RPC call',43)
h.inputTick()
assert(!h.available(now+10499))
assert(h.available(now+10500))
log('Sending RPC call',45)
h.inputTick()
log('Error calling RPC',45,now+250)
h.inputTick()
assert(!h.available(now+449))
assert(h.available(now+451))
console.log('PASS 61ms race, overlapping queues, missing ack expiry, error cooldown')
const l=new Lights(),sent=[]
const frame=(a,b)=>lighting([a,b],1)
l.sent=frame({status:'working',selected:true},{status:'working'}).map(x=>JSON.stringify(x))
const target=frame({status:'unread'},{status:'working',selected:true})
const client={setKeyLighting:async v=>{sent.push([v.identifier,v.color,v.effect,Date.now()]);if(sent.length===2)throw Error('timeout');return {applied:true}}}
await assert.rejects(l.apply(client,1,target),/timeout/)
assert.equal(sent[0][1],color.unread)
assert.equal(sent[1][2],4)
assert.equal(l.sent[0],JSON.stringify(target[0]))
assert.equal(l.sent[1],undefined)
assert(l.sent[4])
const latest=frame({status:'unread'},{status:'idle'})
await l.apply(client,1,latest)
assert.equal(sent.length,3)
assert.equal(sent[2][1],color.idle)
assert.equal(sent[2][0],sent[1][0])
assert(sent[2][3]-sent[1][3]>=250)
assert(sent[1][3]-sent[0][3]>=250)
console.log('PASS green before pulse, only uncertain group retried at current color, BLE spacing')

// Real collision pattern: navigation without a press, native RGB starts
// 65 ms later, followed immediately by a second native request.
const handoff=new Hints()
const at=Date.now()
const event=(t,text)=>handoff.parse(new Date(at+t).toISOString()+' info '+text)
event(0,'[electron-message-handler] IAB_LIFECYCLE received browser sidebar owner sync ownerRoutePath=/')
assert.equal(handoff.available(at+66),false)
event(65,'[CodexMicroService] args=["Sending RPC call, id:",569]')
assert.equal(handoff.available(at+205),false)
event(230,'[CodexMicroService] args=["Received answer, id:",569]')
event(231,'[CodexMicroService] args=["Sending RPC call, id:",570]')
assert.equal(handoff.available(at+300),false)
event(460,'[CodexMicroService] args=["Received answer, id:",570]')
assert.equal(handoff.available(at+480),false)
assert.equal(handoff.available(at+491),true)
console.log('PASS route-driven native RGB collision and back-to-back writes')
fs.rmSync(dir,{recursive:true,force:true})

// Replay a heartbeat in an isolated log. Only a chat-to-chat route or
// quiet chat start can get the shorter guard. Never race a later RPC.
const start=Date.now()
function quiet(){
  const q=new Hints()
  q.started=start-10
  q.file='fixture';q.inputTail={}
  q.parse(new Date(start-3000).toISOString()+' info [CodexMicroService] args=["Received answer, id:",10,"method:","device.status"]')
  return q
}
const nav=(q,ms,path)=>q.parse(new Date(start+ms).toISOString()+' info IAB_LIFECYCLE received browser sidebar owner sync ownerRoutePath='+path)
const aPath='/c/12345678-1234-1234-1234-123456789abc'
const bPath=aPath.slice(0,-1)+'d'
const q=quiet()
q.recentRoute={path:aPath,at:start-500}
nav(q,0,bPath)
assert(!q.available(start+119))
assert(q.available(start+120))
const blue=quiet()
blue.protectChat(start)
assert.equal(blue.keyQuietUntil,start+120)
blue.parse(new Date(start+90).toISOString()+' info [CodexMicroService] args=["Sending RPC call, id:",20]')
assert(!blue.available(start+120))
assert.equal(blue.keyQuietUntil,start+160)
assert(!blue.available(start+161))
for(const mutate of [
  h=>{h.file=null},h=>{h.inputTail=null},h=>{h.batteryAt=0},
  h=>{h.batteryAt=start+480},h=>{h.lastNative=start-950},
  h=>{h.inputRequests.set(5,start-210)},h=>h.protectPress(start)
]){
  const h=quiet();mutate(h);h.protectChat(start)
  assert.equal(h.keyQuietUntil,start+160)
}
for(const path of ['/',aPath.replace('/c/','/local/'),'/c/local-chatgpt:pending']){
  const h=quiet();h.recentRoute={path,at:start-700};nav(h,0,bPath)
  assert.equal(h.keyQuietUntil,start+160)
}
const prior=quiet()
prior.protectPress(start)
prior.protectChat(start+20)
assert.equal(prior.keyQuietUntil,start+160)
console.log('PASS quiet chat guard, native traffic, missing logs, battery window and overlapping key presses')

// Real startup sequence relative to the layer change. The first write
// succeeded, then a second write at +851 raced native RGB at +933.
const startup=new Lights()
startup.activatedAt=start
assert(startup.readyAt(start+571)<=start+571)
startup.nextAt=start+571+255
assert.equal(startup.readyAt(start+851),start+1150)
const startupQueue=new Hints()
startupQueue.parse(new Date(start+933).toISOString()+' info [CodexMicroService] args=["Sending RPC call, id:",60]')
assert(!startupQueue.available(start+1150))
startupQueue.parse(new Date(start+1210).toISOString()+' info [CodexMicroService] args=["Received answer, id:",60]')
assert(startupQueue.available(start+1241))
assert(startup.readyAt(start+1241)<=start+1241)
startup.usb=true
assert.equal(startup.readyAt(start+851),start+826)
console.log('PASS BLE layer activation gap, queue recheck and unchanged USB timing')
