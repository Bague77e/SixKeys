import fs from 'node:fs'
import {randomUUID} from 'node:crypto'
import path from 'node:path'
import {createInterface} from 'node:readline'
import {setTimeout as delay} from 'node:timers/promises'
import {InputClient} from './kit/dist/index.js'
import {root,input,storage,getModel,types,lighting,Lights,Press} from './device.mjs'
import {Catalog,preferences,route} from './state.mjs'

process.umask(0o077)
fs.mkdirSync(root,{recursive:true,mode:0o700})
if(!fs.lstatSync(root).isDirectory()||fs.statSync(root).uid!==process.getuid())throw Error('Private storage unavailable')
fs.chmodSync(root,0o700)
let started=false,offer=null,confirmation=null,managed=false
const auth=path.join(root,'input-access.json')
function localAccess(){
  try{
    const stat=fs.lstatSync(auth)
    if(!stat.isFile()||stat.uid!==process.getuid()||stat.nlink!==1)return null
    if(stat.mode&0o077)fs.chmodSync(auth,0o600)
    const pair=read(auth)
    if(typeof pair?.applicationId==='string'&&pair.applicationId&&typeof pair.token==='string'&&pair.token)return pair
  }catch{}
  return null
}
// A one-use offer expires when the device, profile, configuration or owner changes.
function proposal(kind,index,version,owner){
  const key=JSON.stringify([kind,deviceId,info.serialNumber,index,version,owner])
  if(offer?.key!==key)offer={key,id:randomUUID()}
  if(confirmation!==offer.id){
    confirmation=null
    report(kind,[],{offer:offer.id})
    return false
  }
  confirmation=offer=null
  return true
}
const state=path.join(root,'status.json')
const journal=path.join(root,'completions.json')
const installed=path.join(root,'layer.json')
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
function save(file,value){
  const tmp=file+'.'+randomUUID()+'.new'
  try{
    fs.writeFileSync(tmp,JSON.stringify(value),{mode:0o600,flag:'wx'})
    fs.renameSync(tmp,file)
  }catch(error){
    if(error.code!=='EEXIST')try{fs.unlinkSync(tmp)}catch{}
    throw error
  }
}
const send=value=>process.stdout.write(JSON.stringify(value)+'\n')
let lastMessage='',lastStatus='',presses=0,errors=0,opens=0
function report(code,rows=[],extra={}){
  const stats={code,applied:lights.sent.map(k=>k?JSON.parse(k).color:null),presses,opens,errors,writes:lights.requests,deferrals,profile:info?.deviceStatus?.selectedProfileIndex,
    layer:info?.deviceStatus?.selectedLayerIndex,bound:layout?.layer,original:layout?.original,selected:rows.findIndex(r=>r.selected)+1,slots:rows.map(r=>[r.kind,r.status]),...extra}
  const raw=JSON.stringify(stats)
  if(raw!==lastStatus){lastStatus=raw;save(state,stats)}
  const message=JSON.stringify({...stats,items:rows.map(r=>({title:r.title,kind:r.kind,status:r.status,id:r.id}))})
  if(message!==lastMessage){lastMessage=message;process.stdout.write(message+'\n')}
}
let catalog,client,deviceId,info,layout,frame,press=new Press(),lights=new Lights()
let activate=true,authorize=false,paused=false,locked=false,focused=false
let lastActivity=Date.now(),stamp='',quit=false,refresh=true,revision=0,change=0,lastPoll=0
let inputStamp,manual=false,followMove=false,lastActive=0
let blockedAt=0,blink=null,lightAfter=0,deferrals=0,pendingJump=null,writing=null,retryLights=0,lightFailures=0
// Wake the single reader on desktop changes. Coalesce bursts and keep
// polling as a fallback if the desktop recreates its database or log.
let wake=null,dirty=false,nextLight=Infinity,lastRead=0
const watches=new Map()
function signal(){dirty=true;wake?.()}
function watchDesktop(){
  const paths=[catalog.hints.file,catalog.db.location?.('main'),catalog.global.location?.('main'),catalog.history.location?.('main'),catalog.state.location?.('main')]
    .map((p,i)=>p&&i?p+'-wal':p).filter(Boolean)
  for(const [p,w] of watches)if(!paths.includes(p)){w.close();watches.delete(p)}
  for(const p of paths)if(!watches.has(p))try{
    const w=fs.watch(p,{persistent:false},event=>{
      if(event==='rename'){w.close();watches.delete(p)}
      signal()
    })
    w.on('error',()=>{w.close();watches.delete(p)})
    watches.set(p,w)
  }catch{}
}
let watchAt=0
async function sleepUntilNext(){
  const now=Date.now()
  const fast=now-lastActivity<1600||pendingJump
  const gap=fast?65:220
  const ms=Math.max(1,Math.min(gap,nextLight-now))
  if(!dirty&&!quit)await new Promise(resolve=>{
    const timer=setTimeout(done,ms)
    function done(){clearTimeout(timer);wake=null;resolve()}
    wake=done
  })
  const earliest=lastRead+(fast||nextLight!==Infinity?18:45)
  if(earliest>Date.now()&&!quit)await delay(earliest-Date.now())
  dirty=false
}
let attempts=0,retryFrom=null,failures=0,authHold=false,lastConnect=0,waitUntil=0
const active=()=>layout?.layer!=null&&info?.deviceStatus?.selectedProfileIndex===layout.index&&info.deviceStatus.selectedLayerIndex===layout.layer
function clear(){
  revision++;frame=null;blink=null;pendingJump=null;press=new Press();lights.sent=[];stamp=''
}
function configStamp(){
  if(!fs.existsSync(input))throw Error('storage')
  const stat=fs.statSync(input)
  return stat.ino+':'+stat.mtimeMs+':'+stat.size
}
function changeInfo(data){
  if(info?.deviceStatus?.selectedProfileIndex!==data?.deviceStatus?.selectedProfileIndex||
     info?.deviceStatus?.selectedLayerIndex!==data?.deviceStatus?.selectedLayerIndex)clear()
  info=data
  lights.usb=data.isUsbConnection===true
}
function openSlot(i,row,foregroundOnly=false){
  if(!row||!frame||locked||paused||quit||refresh||!active())return
  pendingJump=null
  try{
    const check=catalog.read(focused)
    if(check.owner!==frame.owner||preferences().source!=='recent'||configStamp()!==inputStamp)return
    const next=check.slots[i]
    if(!next)return
    const matched=row.pending&&row.localKey&&row.localKey===next.localKey&&row.kind===next.kind
    if(!matched&&(next.host!==row.host||next.id!==row.id))return
    if(next.pending){
      // Wait briefly only for this exact conversation. A second press,
      // lock, layer switch or account switch must not launch a stale target.
      pendingJump={key:next.localKey,owner:check.owner,foregroundOnly,until:Date.now()+10000}
      return
    }
    const url=route(next)
    if(url){catalog.hints.protectPress();opens++;send({url,foregroundOnly});signal()}
  }catch{}
}
function dispatchPending(snapshot){
  if(!pendingJump)return
  const request=pendingJump
  const i=snapshot.slots.findIndex(r=>r.localKey===request.key)
  if(request.owner!==snapshot.owner||Date.now()>request.until||i===-1||locked||paused){
    pendingJump=null;return
  }
  if(!snapshot.slots[i].pending)openSlot(i,snapshot.slots[i],request.foregroundOnly)
}
function onKey(event){
  if(refresh||!active()||!frame||paused||locked||quit)return
  if(event.action==='press'||event.action==='click')catalog.hints.protectPress()
  // Read focus at the instant of the press, independently of the lighting frame.
  const hit=press.next(event,deviceId,frame.slots,frame.single||focused)
  if(hit){presses++;lastActivity=Date.now();openSlot(frame.slots.indexOf(hit),hit,focused&&!frame.single)}
}
async function connect(){
  if(Date.now()-lastConnect<2600)return false
  lastConnect=Date.now()
  const c=new InputClient({applicationName:'SixKeys',requestTimeoutMs:10800,addLayerTimeoutMs:30000})
  client=c
  c.on('disconnected',()=>{if(client===c){offer=confirmation=null;clear();refresh=true;deviceId=null;info=null;layout=null}})
  c.on('devicesUpdated',()=>{if(client===c){offer=confirmation=null;refresh=true;clear()}})
  c.on('deviceInfoChanged',e=>{if(client===c&&e.deviceId===deviceId)changeInfo(e.deviceInfo)})
  c.on('keyTriggered',e=>{if(client===c)onKey(e)})
  try{await c.connect()}catch{report('input');return false}
  try{
    const credentials=localAccess()
    if(credentials) {
      await c.authenticate(credentials)
      authorize=false
    }else if(authorize){
      authorize=false;report('approve')
      const pair=await c.requestAuthorization()
      if(quit)return false
      try{save(auth,{applicationId:pair.applicationId,token:pair.token})}
      catch{
        authHold=true;report('authFile');await c.close().catch(()=>{});return false
      }
    }else throw Error('auth')
  }catch(e){
    if(e.code===-32001)try{fs.unlinkSync(auth)}catch{}
    authHold=true;report('auth');await c.close().catch(()=>{});return false
  }
  refresh=true
  return true
}
async function detect(){
  const version=configStamp()
  const list=(await client.getDevices()).filter(d=>types.includes(d.deviceType))
  if(list.length!==1){offer=confirmation=null;deviceId=layout=info=null;report(list.length?'ambiguous':'device');return false}
  deviceId=list[0].id
  const next=await client.getDeviceInfo(deviceId)
  changeInfo(next)
  const s=info.deviceStatus
  if(s?.selectedLayerIndex==null||s.selectedProfileIndex==null){report('device');return false}
  const index=s.selectedProfileIndex
  const old=fs.existsSync(installed)?read(installed):null
  if(old&&(old.serial!==info.serialNumber||old.index!==index)){layout=offer=confirmation=null;report('profile');return false}
  const prior=layout
  layout=null
  layout=getModel(info,index)
  if(prior?.layer!==layout.layer||prior?.original!==layout.original)clear()
  if(!layout.layer||!old){
    if(locked||paused||quit){report(locked?'locked':'native');return false}
    if(s.selectedLayerIndex!==layout.original){report('selectNative');return false}
    if(preferences().source!=='recent'){report('settings');return false}
    const snapshot=catalog.read(false)
    if(!snapshot.slots.length){report('empty');return false}
    const kind=layout.layer?'bind':old?'missing':'create'
    if(!proposal(kind,index,version,snapshot.owner))return false
    activate=true;manual=false
    if(configStamp()!==version||info!==next||locked||paused||quit||!client.connected)return false
  }
  if(!layout.layer){
    const data=storage().find(x=>x.device.deviceType===info.deviceType&&x.device.serialNumber===info.serialNumber)
    if(!data||configStamp()!==version||!catalog.hints.canWrite()){report('busy');return false}
    const backup=path.join(root,'before.json')
    if(!fs.existsSync(backup))save(backup,data)
    save(installed,{serial:info.serialNumber,index,pending:true})
    report('adding')
    try{
      await client.addLayer({deviceId,profileIndex:index,definition:layout.definition})
    }catch(e){
      if([-32602,-32010,-32011,-32014,-32017].includes(e.code))fs.unlinkSync(installed)
      activate=false
      throw e
    }
    for(let i=0;i<40&&!layout.layer&&!quit;i++){
      await delay(500)
      try{layout=getModel(info,index)}catch{}
    }
    if(!layout.layer){report('missing');return false}
    await delay(1200)
    if(!info||!client.connected||info.serialNumber!==next.serialNumber||info.deviceStatus?.selectedProfileIndex!==index)return false
    layout=getModel(info,index)
    if(!layout.layer)return false
  }
  if(old&&!old.pending&&old.layer!==layout.layer&&
     (followMove||s.selectedLayerIndex===old.layer)){
    if(!paused&&!locked){activate=true;manual=true}
  }
  followMove=false
  if(!old||old.pending||old.layer!==layout.layer||old.original!==layout.original)
    save(installed,{serial:info.serialNumber,index,original:layout.original,layer:layout.layer})
  managed=true;offer=confirmation=null;inputStamp=version;refresh=false;lastPoll=Date.now()
  return true
}
async function select(layer,explicit=false){
  if(!client?.connected||!deviceId||layer==null)return false
  const data=await client.getDeviceInfo(deviceId),s=data.deviceStatus
  if(data.serialNumber!==info?.serialNumber||s?.selectedProfileIndex!==layout.index||
     (!explicit&&![layout.original,layout.layer].includes(s.selectedLayerIndex)))return false
  const fresh=getModel(data,layout.index)
  if(fresh.layer!==layout.layer||fresh.original!==layout.original){refresh=true;clear();return false}
  if(s.selectedLayerIndex!==layer){
    // The SDK enforces 160 ms after getDeviceInfo. Re-check both clients
    // after that gap, immediately before the actual layer write.
    const until=Date.now()+(quit?3000:1600)
    await delay(165)
    while(!catalog.hints.canWrite()){
      if(Date.now()>=until)return false
      await delay(35)
    }
    if(!info||info.serialNumber!==data.serialNumber||!layout)return false
    const current=getModel(info,layout.index)
    if(current.original!==layout.original||current.layer!==layout.layer||s.selectedLayerIndex!==info.deviceStatus?.selectedLayerIndex||
        info.deviceStatus.selectedProfileIndex!==layout.index||!client?.connected||
        (layer===layout.layer&&(quit||paused||locked)))return false
    await client.setActiveProfileLayer({deviceId,profileIndex:layout.index,layerIndex:layer})
    lights.activatedAt=layer===layout.layer?Date.now():0
    await delay(400)
  }
  for(let i=0;i<5;i++){
    const data=await client.getDeviceInfo(deviceId)
    changeInfo(data)
    if(data.deviceStatus?.selectedLayerIndex===layer)return true
    await delay(350)
  }
  return false
}
async function restore(){
  clear()
  await writing
  if(managed&&active())return await select(layout.original)
  return true
}
async function tick(){
  if(!started||authHold||quit)return
  if(paused&&!active()){report('native');return}
  if(!catalog){
    catalog=new Catalog()
    try{catalog.read(false);preferences()}catch(e){catalog.close();catalog=null;throw e}
    let saved
    try{saved=read(journal)}catch{}
    catalog.restoreCompletions(saved)
  }
  if(!client?.connected&&!await connect())return
  if(quit)return
  if(!refresh && inputStamp!==configStamp()){
    followMove=active()||Date.now()-lastActive<1600
    refresh=true;clear()
  }
  if(refresh){
    if(!await detect()){clear();waitUntil=Date.now()+1000;return}
    if(quit)return
  }
  if(!writing&&Date.now()-lastPoll>15000&&Date.now()-lastActivity>1000){
    changeInfo(await client.getDeviceInfo(deviceId))
    lastPoll=Date.now()
    lights.nextAt=Math.max(lights.nextAt,lastPoll+165)
    if(info.deviceStatus?.selectedProfileIndex!==layout.index){refresh=true;clear();return}
  }
  const pref=preferences()
  if(paused||pref.source!=='recent'){
    if(active()&&!await restore()){report('restore');return}
    report(paused?'native':'settings')
    return
  }
  if(activate&&layout?.layer&&!locked){
    catalog.read(false)
    const explicit=manual,from=info.deviceStatus.selectedLayerIndex
    const sameProfile=info.deviceStatus.selectedProfileIndex===layout.index
    const samePosition=!retryFrom||(retryFrom.from===from&&retryFrom.target===layout.layer&&
      retryFrom.index===layout.index&&retryFrom.serial===info.serialNumber)
    if(!active()&&sameProfile&&samePosition&&(explicit||from===layout.original)){
      // A native BLE transaction in progress can also time out kb.pl.set.
      // Wait for the native queue before selecting. Re-detect the physical
      // position on timeout and never override a subsequent manual move.
      if(!catalog.hints.canWrite()){report('switch');waitUntil=Date.now()+65;return}
      let ok=false
      try{ok=await select(layout.layer,explicit)}catch{errors++}
      if(!ok){
        retryFrom={from,index:layout.index,serial:info?.serialNumber,target:layout.layer}
        if(++attempts>=3){activate=false;manual=false;retryFrom=null}
        refresh=true;clear();report('switch');waitUntil=Date.now()+1600;return
      }
    }
    activate=false;manual=false;retryFrom=null;attempts=0
  }
  if(!active()){pendingJump=null;report('other');return}
  lastActive=Date.now()
  const snapshot=catalog.read(focused&&!locked)
  if(catalog.changed)try{
    save(journal,[...catalog.completions.values()])
    catalog.changed=false
  }catch{}
  if(Date.now()>watchAt){watchAt=Date.now()+3000;watchDesktop()}
  const digest=snapshot.slots.map(r=>r.id+r.status+Number(r.selected)).join('|')
  if(digest!==stamp){
    stamp=digest;lastActivity=Date.now()
    // Native status changes can start a multi-packet BLE transfer. Give it priority.
    // A new turn can precede the native rgbcfg log by ~100 ms. Guard
    // that window without delaying a key event or ordinary selection.
    const started=frame&&snapshot.slots.filter(r=>r.status==='working'&&
      !frame.slots.some(old=>old.id===r.id&&old.host===r.host&&old.status==='working'))
    if(started?.length){
      const chatOnly=started.every(r=>r.host==='chatgpt'&&!r.pending)&&
        !snapshot.slots.some(r=>r.kind==='codex'&&(r.status==='working'||r.selected))&&
        !frame.slots.some(r=>r.kind==='codex'&&(r.status==='working'||r.selected))
      if(chatOnly)catalog.hints.protectChat(lastActivity)
      else catalog.hints.protectPress(lastActivity)
    }
    // Avoid a second fixed delay on a selection change. A key press or
    // new turn already has a guard and both device queues are rechecked.
    const selectionOnly=frame&&frame.slots.length===snapshot.slots.length&&
      snapshot.slots.every((r,i)=>r.host===frame.slots[i].host&&r.id===frame.slots[i].id&&r.status===frame.slots[i].status)
    lightAfter=Date.now()+(selectionOnly?0:48)
  }
  const dim=(locked&&pref.lock)||Date.now()-lastActivity>pref.timeout
  const current=revision
  const first=snapshot.slots[0]
  // When a new run replaces another blue key, give that key a brief
  // pulse as feedback even though its RGB value is already correct.
  if(first&&frame?.slots[0]&&first.status==='working'&&first.id!==frame.slots[0].id&&
    frame.slots[0].status==='working'&&!first.selected&&
    !frame.slots.some(r=>r.id===first.id||r.localKey&&r.localKey===first.localKey)){
    blink={id:first.id,until:Date.now()+1600}
  }
  if(blink&&(first?.id!==blink.id||first.status!=='working'||Date.now()>=blink.until))blink=null
  if(blink)first.pulsing=true
  const update=lighting(snapshot.slots,dim?0:pref.brightness)
  if(frame&&(snapshot.owner!==frame.owner||pref.single!==frame.single))press.resetSequence()
  frame={...snapshot,single:pref.single}
  dispatchPending(snapshot)
  report(locked?'locked':'active',locked?[]:snapshot.slots)
  if(writing||!update.some((v,i)=>JSON.stringify(v)!==lights.sent[i]))return
  const earliest=Math.max(retryLights,lightAfter,lights.readyAt(Date.now()))
  if(Date.now()<earliest){nextLight=earliest;return}
  const available=()=>{
    if(!catalog.hints.canWrite()){
      if(!blockedAt){blockedAt=Date.now();deferrals++}
      const h=catalog.hints
      nextLight=Math.max(h.quietUntil,h.keyQuietUntil,Date.now()+(Date.now()-blockedAt>1200?110:24))
      return false
    }
    blockedAt=0
    return true
  }
  // Send only one group at a time and rebuild the next one from the latest
  // snapshot. Neither BLE acknowledgements nor throttling stall key dispatch.
  const valid=()=>current===revision&&active()&&!quit&&!paused
  writing=lights.apply(client,deviceId,update,valid,available,true)
    .then(ok=>{if(ok&&valid()){failures=0;lightFailures=0}})
    .catch(err=>{
      if(!valid())return
      errors++;lightFailures++
      if(!client?.connected||[-32004,-32005].includes(err.code)){refresh=true;clear()}
      // A timed-out LED update must not suspend navigation. Retry the
      // latest colors without replaying stale frames or resetting the layer.
      retryLights=Date.now()+(err.code===-32017?1100:Math.min(3000,240*lightFailures))
    })
    .finally(()=>{writing=null;signal()})
}
const commands=createInterface({input:process.stdin})
commands.on('line',line=>{
  signal()
  if(line==='quit'){quit=true;return}
  if(line.startsWith('begin ')&&!started){
    const setup=JSON.parse(line.slice(6))
    authorize=setup.request===true
    started=true
    return
  }
  if(line.startsWith('confirm ')&&offer&&line.slice(8)===offer.id&&!locked&&!paused){
    confirmation=offer.id;refresh=true;waitUntil=0
  }
  if(line==='lock'){locked=true;offer=confirmation=null;clear()}
  if(line==='unlock'){locked=false;lastActivity=Date.now();clear()}
  if(line==='front'||line==='back'){
    const next=line==='front'
    if(next!==focused)press.resetSequence()
    focused=next
    if(!focused&&pendingJump?.foregroundOnly)pendingJump=null
  }
  if(line==='wake'){lastActivity=Date.now();refresh=true;clear()}
  if(line==='native'){offer=confirmation=null;manual=false;paused=true;activate=false;waitUntil=0;clear()}
  if(line==='enable'){
    attempts=0;retryFrom=null;retryLights=0;lightFailures=0
    paused=false;activate=true;manual=true;refresh=true;waitUntil=0;lastActivity=Date.now();clear()
    if(!client?.connected)lastConnect=0
    if(authHold){authHold=false;authorize=true;lastConnect=0}
  }
  if(line.startsWith('slot ')){
    const [,index,id]=line.split(' '),i=Number(index)
    if(id&&frame?.slots[i]?.id===id)openSlot(i,frame.slots[i])
  }
  if(line==='failed'){errors++;lastMessage=''}
})
commands.on('close',()=>{quit=true;signal()})
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{quit=true})
while(!quit){
  lastRead=Date.now();nextLight=Infinity
  try{
    if(Date.now()>waitUntil)await tick()
  }catch(e){
    errors++;failures++;clear()
    offer=confirmation=null
    const code=e.code==='ENOENT'?'config':e.code==='ERR_SQLITE_ERROR'?'schema':Number.isInteger(e.code)?String(e.code):['database','schema','account','storage','original','device','layout','changed','full','duplicate'].includes(e.message)?e.message:'unavailable'
    if(!refresh&&failures>=3&&active()&&e.code!==-32017){
      try{await restore();paused=true}catch{}
    }
    if(e.code===-32004||e.code===-32005||!client?.connected)refresh=true
    report('error',[],{reason:code})
    waitUntil=Date.now()+(refresh?650:e.code===-32017?1800:3000)
  }
  await sleepUntilNext()
}
for(const w of watches.values())w.close()
let restored=!managed||!!(client?.connected&&info&&layout)
try{await writing;restored=await restore()&&restored}catch{restored=false}
try{await client?.close()}catch{}
catalog?.close()
report('stopped',[],{restored})
process.exit(0)
