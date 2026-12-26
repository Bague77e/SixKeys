import {createHash} from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {DatabaseSync} from 'node:sqlite'

const base=path.join(os.homedir(),'.codex')
export const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const remote=/^remote-control:env_[a-zA-Z0-9_-]+$/
const projectID=/^g-p-[a-f0-9]{32}$/
const projectPath=/^\/g\/(g-p-[a-f0-9]{32})(-[a-z0-9_-]{1,160})?\/c\/([a-f0-9-]{36})(?:[?#]|$)/i
const openDB=(p)=>new DatabaseSync(path.join(base,p),{readOnly:true,timeout:60})
function setting(db,key,scope='global'){
  return JSON.parse(db.prepare('SELECT value FROM settings WHERE scope=? AND key=?').get(scope,key)?.value??'null')
}
export function preferences(){
  const text=fs.readFileSync(path.join(base,'config.toml'),'utf8')
  const get=key=>text.match(new RegExp('^codex-micro-'+key+'\\s*=\\s*"?([^"\\s#]+)','m'))?.[1]
  return {source:get('agent-source')??'recent',single:get('single-tap-agent-keys')==='true',
    brightness:Math.max(0,Math.min(100,Number(get('lighting-brightness')??100)))/100,
    timeout:({off:Infinity,'30-seconds':30000,'1-minute':60000,'3-minutes':180000,'5-minutes':300000,'10-minutes':600000,
      '30-minutes':1800000,'1-hour':3600000,never:Infinity})[get('lighting-auto-off')]??180000,
    lock:get('lights-off-when-locked')==='true'}
}
export function route(row){
  if(!row || !uuid.test(row.id))return null
  if(row.kind==='chatgpt'||row.kind==='work'){
    const project=typeof row.project==='string'&&/^g-p-[a-f0-9]{32}(?:-[a-z0-9_-]{1,160})?$/i.test(row.project)
    return 'https://chatgpt.com'+(project?'/g/'+row.project:'')+'/c/'+row.id
  }
  if(row.kind!=='codex')return null
  if(row.host==='local')return 'codex://threads/'+row.id
  if(remote.test(row.host))return 'codex://threads/'+row.id+'?hostId='+encodeURIComponent(row.host)
  return null
}
export function status(row,{active=false,local,unread=false,event,selected=false}={}){
  const during=active||local==='inProgress'||[3,5,6].includes(row.async)
  if(local==='failed'||event==='error')return 'error'
  if(event==='approval'||event==='input')return 'attention'
  if(during||event==='working')return 'working'
  if(!selected && (row.async===4||unread||event==='unread'))return 'unread'
  return 'idle'
}
// The desktop logs contain some state transitions not present in the catalog.
// Only indexed events with an exact conversation id are accepted. Never match by title or timing.
export class Hints {
  events=new Map()
  finishedTurns=new Map()
  archived=new Map()
  aliases=new Map()
  running=new Map()
  paths=new Map()
  localPaths=new Map()
  codexStarts=new Map()
  localChats=new Map()
  chatVisits=new Map()
  // Retain only the desktop's canonical project segment, never a whole URL.
  // A conversation's current catalog membership always takes precedence.
  projectNames=new Map()
  rememberProject(path){
    const match=projectPath.exec(path)
    if(match?.[2]&&uuid.test(match[3]))this.projectNames.set(match[1],match[1]+match[2])
  }
  priorVisits=new Map()
  ended=new Map()
  deleted=new Set()
  starts=new Map()
  otherFiles=new Map()
  // AppServerConnection is logged by a separate desktop process. Keep its
  // cursor independent from the main window and native lighting log.
  scanStarts(files){
    const keep=new Set()
    for(const {p,stat} of files.slice(0,6)){
      keep.add(p)
      if(!this.otherFiles.has(p)||stat.size<this.otherFiles.get(p).pos)
        this.otherFiles.set(p,{pos:Math.max(0,stat.size-256000),partial:''})
    }
    for(const p of this.otherFiles.keys())if(!keep.has(p))this.otherFiles.delete(p)
  }
  readStarts(){
    for(const [p,c] of this.otherFiles)try{
      const size=fs.statSync(p).size
      if(size<=c.pos)continue
      const fd=fs.openSync(p,'r')
      try{
        const b=Buffer.alloc(Math.min(256000,size-c.pos))
        const n=fs.readSync(fd,b,0,b.length,c.pos)
        c.pos+=n
        const lines=(c.partial+b.toString('utf8',0,n)).split('\n')
        c.partial=lines.pop().slice(-4096)
        for(const line of lines)if(line.includes('[AppServerConnection] response_routed ')&&
          line.includes(' errorCode=null ')&&/ method=(?:turn\/start|thread\/(?:un)?archive) /.test(line)){
          const id=line.match(/ conversationId=([^ ]+)/)?.[1],at=Date.parse(line.slice(0,24))
          if(!uuid.test(id)||!(at>=this.started))continue
          if(line.includes(' method=turn/start ')){
            if(at>(this.starts.get(id)??0))this.starts.set(id,at)
          }else if(at>(this.archived.get(id)?.at??0)){
            this.archived.set(id,{at,hidden:line.includes(' method=thread/archive ')})
          }
        }
      }finally{fs.closeSync(fd)}
    }catch{}
  }
  recentRoute=null
  started=Date.now()
  last=0
  requests=new Map()
  quietUntil=0
  batteryAt=0
  // The Input app has its own serialized device queue, including app focus
  // updates that SixKeys never requests. Follow only RPC IDs and timestamps.
  inputRequests=new Map()
  inputFile=path.join(os.homedir(),'Library/Logs/input/main.log')
  inputTail=null
  keyQuietUntil=0
  chatFallbackUntil=0
  lastNative=0
  // Only a quiet chat update may use the shorter deadline. A recent device
  // poll is a heartbeat and lets us stay clear of the next battery query.
  chatQuiet(now){
    return !!this.file && !!this.inputTail && !this.requests.size && !this.inputRequests.size &&
      now-this.lastNative>1000 && now>=this.quietUntil &&
      this.batteryAt>now+600 && this.batteryAt<=now+60000
  }
  protectChat(now=Date.now()){
    if(!this.chatQuiet(now))return this.protectPress(now)
    this.keyQuietUntil=Math.max(this.keyQuietUntil,now+120)
    this.chatFallbackUntil=Math.max(this.chatFallbackUntil,now+160)
  }
  inputTick(){
    try{
      const {ino,size}=fs.statSync(this.inputFile)
      let c=this.inputTail
      if(!c||c.ino!==ino||size<c.pos||size-c.pos>131072){
        this.inputTail=c={ino,pos:Math.max(0,size-65536),partial:''}
        this.inputRequests.clear()
      }
      if(c.pos===size)return
      const fd=fs.openSync(this.inputFile,'r')
      try{
        const buf=Buffer.alloc(size-c.pos)
        const n=fs.readSync(fd,buf,0,buf.length,c.pos)
        c.pos+=n
        const lines=(c.partial+buf.toString('utf8',0,n)).split('\n')
        c.partial=lines.pop().slice(-512)
        for(const line of lines){
          const m=line.match(/\|wl_rpc_client\|\s+(Sending RPC call|Received answer|Error calling RPC), id: (\d+)/)
          if(!m)continue
          const at=Date.parse(line.slice(1,24).replace(' ','T'))
          if(!Number.isFinite(at)||at>Date.now()+500)continue
          if(m[1]==='Sending RPC call')this.inputRequests.set(m[2],at)
          else {
            this.inputRequests.delete(m[2])
            this.quietUntil=Math.max(this.quietUntil,at+(m[1]==='Error calling RPC'?200:20))
          }
        }
      }finally{fs.closeSync(fd)}
    }catch{this.inputTail=null}
  }
  protectPress(now=Date.now()){
    this.keyQuietUntil=Math.max(this.keyQuietUntil,now+160)
  }
  available(now=Date.now()){
    for(const pending of [this.requests,this.inputRequests])
      for(const [id,at] of pending)if(now-at>=10500)pending.delete(id)
    // Never shorten an earlier press guard. Recheck the queues after
    // reading both log tails, including traffic since the chat event.
    if(now<this.chatFallbackUntil&&!this.chatQuiet(now))
      this.keyQuietUntil=Math.max(this.keyQuietUntil,this.chatFallbackUntil)
    return !this.requests.size&&!this.inputRequests.size&&now>=this.keyQuietUntil&&now>=this.quietUntil&&
      (!this.batteryAt||now<this.batteryAt-200||now>this.batteryAt+250)
  }
  canWrite(){
    this.tick()
    this.inputTick()
    return this.available()
  }
  parse(line){
    const at=Date.parse(line.slice(0,24))
    if(!Number.isFinite(at))return
    if(line.includes('[CodexMicroService]')){
      const match=line.match(/"(Sending RPC call|Received answer|Error calling RPC), id:",(\d+)/)
      if(!match)return
      const [,action,request]=match
      this.lastNative=Math.max(this.lastNative,at)
      if(action==='Sending RPC call')this.requests.set(request,at)
      else {
        this.requests.delete(request)
        this.quietUntil=Math.max(this.quietUntil,at+(action==='Received answer'?30:220))
        if(line.includes('"device.status"'))this.batteryAt=at+60000
      }
      return
    }
    const token=k=>line.match(new RegExp(' '+k+'=([^ ]+)'))?.[1]
    const id=token('conversationId')
    const save=(key,value)=>{
      if(uuid.test(key)&&at>=(this.events.get(key)?.at??0))this.events.set(key,{at,value})
    }
    if(line.includes('errorCode=conversation_deleted ')){
      const gone=line.replaceAll('\\','').match(/"conversation_id"\s*:\s*"([a-f0-9-]+)"/i)?.[1]
      if(uuid.test(gone))this.deleted.add(gone)
      return
    }
    if(line.includes('IAB_LIFECYCLE')){
      if(line.includes('prepared local Work session route')){
        if(!id||at<(this.ended.get(id)??0)||at<(this.running.get(id)??0))return
        this.ended.delete(id)
        this.running.set(id,at)
      }
      if(line.includes('canceled local Work session route')){
        if(!id||at<(this.running.get(id)??0))return
        if(this.running.has(id)||uuid.test(id))this.ended.set(id,Math.max(at,this.ended.get(id)??0))
        if(uuid.test(id)&&this.events.get(id)?.value==='working')save(id,'idle')
        this.running.delete(id)
      }
      if(line.includes('reassigned browser use route')){
        const src=token('sourceConversationId'),target=token('targetConversationId')
        if(src?.startsWith('local-chatgpt:')&&target)this.aliases.set(target,src)
      }
      if(line.includes('received browser sidebar owner sync')){
        const path=token('ownerRoutePath')?.replace(/%3A/ig,':')
        this.rememberProject(path)
        if(path && at>=(this.recentRoute?.at??0)){
          // The native controller can start its own write ~65 ms after a
          // sidebar route change, including changes made without key presses.
          if(this.recentRoute?.path!==path&&at>=this.started&&at<=Date.now()+500){
            const chatPath=p=>/^\/(?:g\/[^/]+\/)?c\/([a-f0-9-]{36})(?:[?#]|$)/i.test(p)&&uuid.test(selectedId(p))
            if(chatPath(this.recentRoute?.path)&&chatPath(path))this.protectChat(at)
            else this.protectPress(at)
          }
          this.recentRoute={path,at}
        }
        if(id?.startsWith('client-new-thread:')&&uuid.test(id.slice(18))&&
           path?.split(/[?#]/)[0]==='/local/'+id&&!this.codexStarts.has(id)){
          this.codexStarts.set(id,at)
        }
        const seenId=selectedId(path)
        if(seenId&&at<this.started)this.priorVisits.set(seenId,at)
        const local=path?.match(/^\/(?:g\/[^/]+\/)?c\/(local-chatgpt:[0-9a-f-]{36})(?:[?#]|$)/i)?.[1]
        if(local&&uuid.test(local.slice(14))){
          if(id?.startsWith('client-new-thread:'))this.localPaths.set(local,id)
          if(at>=this.started&&!this.localChats.has(local))this.localChats.set(local,at)
        }
        const chat=path?.match(/^\/(?:g\/[^/]+\/)?c\/([a-f0-9-]{36})/i)?.[1]
        if(uuid.test(chat)&&at>=this.started)this.chatVisits.set(chat,at)
        if(uuid.test(chat)&&id?.startsWith('client-new-thread:')){
          const prior=this.paths.get(id)
          this.paths.set(id,prior&&prior!==chat?'ambiguous':chat)
        }
      }
      return
    }
    if(!uuid.test(id))return
    if(line.includes('chatgpt_conversation_refetch_started')){
      if(['active-tpp-turn','active-async-turn','streaming'].includes(token('statusBefore')))save(id,'working')
    }
    if(line.includes('chatgpt_conversation_refetch_completed')){
      const state=token('statusAfter')
      // A refetch may preserve the current node. Only accept an unchanged,
      // explicit renderer status in that case, not a discarded transition.
      const retained=token('currentNodeApplied')==='false' && state===token('statusBefore')
      if(token('currentNodeApplied')!=='true'&&!retained)return
      if(['active-tpp-turn','active-async-turn','streaming'].includes(state))save(id,'working')
      if(state==='error')save(id,'error')
      if(state==='idle')save(id,'idle')
    }
    if(line.includes('[desktop-notifications]')){
      const kind=token('kind')
      if(line.includes('received turn-complete')){
        const turn=token('turnId')
        if(uuid.test(turn))this.finishedTurns.set(id,turn)
        save(id,'idle')
      }
      if(line.includes('show notification')){
        const value=({'turn-complete':'unread',approval:'approval',input:'input','turn-failed':'error'})[kind]
        if(value)save(id,value)
      }
    }
  }
  tick(){
    try{
      const now=Date.now()
      if(!this.file||now-this.last>10000){
        this.last=now
        const d=new Date()
        const dir=path.join(os.homedir(),'Library/Logs/com.openai.codex',String(d.getFullYear()),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0'))
        const files=fs.readdirSync(dir).filter(n=>n.includes('-t0-')&&n.endsWith('.log')).map(n=>path.join(dir,n))
          .map(p=>({p,stat:fs.statSync(p)})).sort((a,b)=>b.stat.mtimeMs-a.stat.mtimeMs)
        this.scanStarts(files)
        for(const {p,stat} of files.slice(0,5)){
          const fd=fs.openSync(p,'r')
          try{
            const buf=Buffer.alloc(Math.min(262144,stat.size))
            fs.readSync(fd,buf,0,buf.length,stat.size-buf.length)
            if(!buf.includes('[CodexMicroService]')&&!buf.includes('[browser-session-registry]')&&!buf.includes('chatgpt_conversation_refetch_')&&!buf.includes('IAB_LIFECYCLE received browser sidebar owner sync'))continue
            if(this.file!==p||this.pos>stat.size){
              this.file=p;this.pos=Math.max(0,stat.size-2500000);this.partial=''
              this.events.clear();this.aliases.clear();this.running.clear();this.paths.clear();this.localPaths.clear();this.recentRoute=null;this.requests.clear();this.batteryAt=0
            }
            break
          }finally{fs.closeSync(fd)}
        }
      }
      this.readStarts()
      if(!this.file)return
      const size=fs.statSync(this.file).size
      if(size<=this.pos)return
      const fd=fs.openSync(this.file,'r')
      try{
        const b=Buffer.alloc(Math.min(size-this.pos,2500000))
        const n=fs.readSync(fd,b,0,b.length,this.pos)
        this.pos+=n
        const lines=(this.partial+b.toString('utf8',0,n)).split('\n')
        this.partial=lines.pop().slice(-4096)
        for(const line of lines)if(/\[CodexMicroService\].*(?:Sending RPC call|Received answer|Error calling RPC)|IAB_LIFECYCLE|errorCode=conversation_deleted |chatgpt_conversation_refetch_(?:started|completed)|\[desktop-notifications\] (show notification|received turn-complete)/.test(line)) this.parse(line)
      }finally{fs.closeSync(fd)}
    }catch{this.batteryAt=0}
  }
  // Work can start on a local route and finish on its bound server ID.
  // Only retire a preparation when the matching end is at least as recent.
  workEnded(id,at){
    const event=this.events.get(id)
    return this.ended.get(id)>=at||
      (event?.at>=at&&['idle','unread','error'].includes(event.value))
  }
  // Follow-up turns on an existing Work conversation use the server UUID
  // directly. Only promote a matching catalog row in this account.
  workStart(id,now){
    const at=this.running.get(id)
    if(!uuid.test(id)||!at||at>now+5000||now-at>3600000||this.deleted.has(id))return
    if(this.workEnded(id,at))return
    return at
  }
  // New Work conversations have a local route before they get a server ID.
  // Keep the action identity during that handoff. Never guess by title or time.
  inFlight(rows,host,bindings,current,active,now){
    const byId=new Map(rows.map(r=>[r.id,r]))
    const selected=selectedId(current,bindings)
    for(const [key,at] of this.running){
      const alias=this.localPaths.get(key)
      if(!key?.startsWith('local-chatgpt:')||!uuid.test(key.slice(14))||now-at>3600000)continue
      const viaAlias=this.paths.get(alias)
      const bound=bindings[key]
      const fromAlias=uuid.test(viaAlias)&&(active.has(viaAlias)||selected===viaAlias||byId.has(viaAlias))?viaAlias:null
      const id=uuid.test(bound)?bound:fromAlias
      if(this.deleted.has(id))continue
      if(id&&this.workEnded(id,at)){
        // Keep the binding for selection, but don’t promote or relight a
        // finished chat. A new turn has its own, newer activity signal.
        const row=byId.get(id)
        if(row?.host===host)row.localKey=key
        // If the first catalog entry is still pending, retain the same
        // target briefly so the completion can be shown and acknowledged.
        const end=Math.max(this.ended.get(id)||0,this.events.get(id)?.at||0)
        if(!row&&now-end<90000){
          const item={id,host,source:'chatgpt',origin:'tpp',at:at/1000,updated:at/1000,
            title:'New Work Conversation',localKey:key,live:false}
          rows.push(item);byId.set(id,item)
        }
        continue
      }
      if(!this.localChats.has(key))this.localChats.set(key,at)
      if(id&&byId.has(id)){
        const r=byId.get(id)
        if(r.host===host){r.at=Math.max(r.at,at/1000);r.localKey=key;r.live=true}
        continue
      }
      if(!id&&at<this.started-2000&&!current.includes(key))continue
      if(!id&&now-at>90000)continue
      const item={id:id||key,host,source:'chatgpt',origin:'tpp',at:at/1000,updated:at/1000,
        title:id?'New Work Conversation':'New Work Conversation · Connecting…',localKey:key,pending:!id,live:true}
      rows.push(item);byId.set(item.id,item)
    }
  }
  // Ordinary ChatGPT may provide a local route without a Work preparation.
  // Keep the same key on completion while the sidebar catalog catches up.
  chatBridge(rows,host,bindings,current,active,now){
    const key=current.match(/^\/(?:g\/[^/]+\/)?c\/(local-chatgpt:[a-f0-9-]{36})(?:[?#]|$)/i)?.[1]
    if(key&&uuid.test(key.slice(14))&&!this.localChats.has(key))this.localChats.set(key,now)
    for(const [k,t] of this.localChats){
      if(this.running.has(k))continue
      const end=this.ended.get(k)
      const linked=this.paths.get(this.localPaths.get(k))
      const id=bindings[k]??(uuid.test(linked)&&(active.has(linked)||rows.some(x=>x.host===host&&x.id===linked))?linked:null)
      const entry=id&&rows.find(x=>x.id===id)
      if(entry?.host===host){
        entry.localKey=k
        if(end){
          entry.finished=end
          // On completion the catalog can still contain the prior turn for
          // several ticks. Do not send the key to the old position and back.
          if(end>=this.started&&now-end<15000&&entry.at*1000<end){
            entry.at=end/1000
            continue
          }
        }
        this.localChats.delete(k)
        continue
      }
      if(entry||this.deleted.has(id)||now-(end||t)>90000){
        this.localChats.delete(k);continue
      }
      if(id&&!uuid.test(id)||!id&&(end||(!this.localPaths.has(k)&&key!==k)))continue
      const done=end||this.events.get(id)?.value==='idle'&&this.events.get(id).at
      const title=end?'New Work Conversation':'New ChatGPT Conversation'
      rows.push({id:id||k,host,localKey:k,source:'chatgpt',origin:end?'tpp':null,
        at:(done||t)/1000,updated:t/1000,title:id?title:title+' · Connecting…',
        pending:!id,live:!done||active.has(id),finished:done})
    }
  }
  newCodex(rows,bindings,activity,hosts,now){
    for(const [key,at] of this.codexStarts){
      if(at<this.started||now-at>30000)continue
      const id=bindings[key]
      if(id&&!uuid.test(id))continue
      const entry=id&&rows.find(r=>r.id===id)
      if(entry){
        if(entry.source!=='chatgpt')entry.localKey=key
        continue
      }
      // A /local/client-new-thread path can actually be a remote Codex
      // thread. Wait for an exact account-scoped host rather than guessing.
      const host=id&&hosts.find(h=>(h==='local'||remote.test(h))&&
        Number(activity[JSON.stringify([h,id])])>=at-15000)
      rows.push({id:host?id:key,host:host||'pending',source:'vscode',localKey:key,
        title:host?'New Codex Conversation':'New Codex Conversation · Connecting…',at:at/1000,updated:at/1000,pending:!host,live:true})
    }
  }
  get(id,updated,now=Date.now(),bindings={}){
    for(const [key,at] of this.running){
      if(now-at>3600000||!key?.startsWith('local-chatgpt:'))continue
      if(this.workEnded(id,at))continue
      if(bindings[key]===id)return 'working'
      if(!bindings[key])for(const [alias,src] of this.aliases)
        if(src===key&&this.paths.get(alias)===id)return 'working'
    }
    const event=this.events.get(id)
    if(event&&event.at>=updated-2500&&now-event.at<1800000)return event.value
  }
}
export function selectedId(raw,bindings={}){
  const path=typeof raw==='string'?raw:raw?.route
  if(typeof path!=='string')return
  const segment=path.split(/[?#]/,1)[0].split('/').filter(Boolean).at(-1)
  if(!segment)return
  if(uuid.test(segment))return segment
  const mapped=bindings[segment.replace(/%3A/ig,':')]
  return uuid.test(mapped)?mapped:undefined
}
export class Catalog {
  constructor(){
    try {
    this.global=openDB('.codex-global-state.sqlite')
    this.db=openDB('sqlite/codex.db')
    this.history=openDB('thread_history_1.sqlite')
    this.state=openDB('state_5.sqlite')
    this.hints=new Hints()
    // Older desktop catalogs have no project_id column.
    const project=this.db.prepare('PRAGMA table_info(local_thread_catalog)').all()
      .some(c=>c.name==='project_id')?'project_id':'NULL'
    const eligible=`SELECT thread_id AS id,host_id AS host,source_kind AS source,
      ${project} AS project,
      source_recency_at AS at,source_updated_at AS updated,chatgpt_async_status AS async,
      conversation_origin AS origin,substr(display_title,1,80) AS title FROM local_thread_catalog
      WHERE host_id=? AND missing_candidate=0 AND source_kind IN ('chatgpt','vscode','cli','exec')
      AND (thread_source IS NULL OR thread_source NOT IN ('agent_forked_thread','cloud_threads.create'))
      `
    this.find=this.db.prepare(eligible+' ORDER BY source_recency_at DESC,source_created_at DESC LIMIT 12')
    this.findOne=this.db.prepare(eligible+' AND thread_id=?')
    this.turn=this.history.prepare('SELECT status,started_at,rollout_ordinal FROM thread_turns WHERE thread_id=? ORDER BY rollout_ordinal DESC LIMIT 1')
    this.unread=this.state.prepare('SELECT first_unread_turn,last_published_turn FROM thread_read_receipts WHERE thread_id=?')
    } catch (error) {
      this.close()
      throw Error(error.code==='ERR_SQLITE_ERROR' && error.errcode===14?'database':'schema')
    }
  }
  // Only the service enables this bounded, local completion journal. Keys
  // and turn fingerprints are scoped to the desktop owner and exact host.
  restoreCompletions(records=[]){
    this.completions=new Map()
    if(!Array.isArray(records))return
    for(const x of records.slice(-128)){
      if(/^[a-f0-9]{64}$/.test(x?.key)&&/^[a-f0-9]{64}$/.test(x?.turn)&&
         Number.isFinite(x.at)&&typeof x.read==='boolean')this.completions.set(x.key,x)
    }
  }
  remember(key,turn,read,at){
    const prev=this.completions.get(key)
    if(read==null&&!prev||prev?.turn===turn&&prev.read===read)return
    this.completions.delete(key)
    if(read!=null)this.completions.set(key,{key,turn,read,at})
    if(this.completions.size>128)this.completions.delete(this.completions.keys().next().value)
    this.changed=true
  }
  // A completed turn is acknowledged once, even if the desktop's notification
  // and unread receipt are still present on later reads. A new run resets it.
  completion(r,row,focused,now){
    const k=r.host+'|'+r.id
    const prev=this.seen.get(k)??(r.localKey&&this.seen.get(r.host+'|'+r.localKey))
    const tracking=this.completions&&uuid.test(r.id)&&!row.pending&&r.updated!=null
    const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
    const key=tracking?hash([this.owner,r.host,r.id]):null
    const fingerprint=tracking?hash([r.updated,r.host==='local'?r.turn:null]):null
    const saved=tracking&&!prev&&this.completions.get(key)
    const viewing=focused&&row.selected
    const raw=row.status
    const finished=r.finished||prev?.finished||0
    const newTurn=r.turn!=null&&prev?.turn!=null&&r.turn!==prev.turn
    const newFinish=!!r.finished&&r.finished>(prev?.finished||0)
    let green=prev?.green||0,read=!!prev?.read
    if(raw==='idle'||raw==='unread'){
      const completed=prev?.raw==='working'||newFinish
      if(completed||newTurn){read=false;green=0}
      if(completed)green=now
      if(saved&&saved.turn===fingerprint&&!completed&&now>=saved.at){
        const visited=this.hints.priorVisits.get(r.id)>saved.at
        read=saved.read||visited
        if(!read)green=saved.at
      }
      // An unread flag can disappear on a desktop refresh before the user
      // visits. Keep the notice attached to this turn, never to a key number.
      if(!read&&raw==='unread'&&!green&&!viewing)green=now
      if(viewing){
        // Only pulse when the same conversation was already open at completion.
        // A visit from a different conversation acknowledges immediately.
        if(!prev?.viewing||!green||now-green>=4000){green=0;read=true}
      }else if(prev?.viewing&&green&&!completed){
        green=0;read=true
      }
      // A delayed duplicate of a notification for this same turn cannot
      // reopen it. Without a turn ID, use a new unread edge for async chats.
      if(read&&raw==='unread'&&prev?.raw==='idle'&&!prev?.viewing&&!viewing&&
         r.turn==null&&r.notice!=null&&r.notice!==(prev?.notice??null)&&!r.replayed)read=false
      row.status=green||(!read&&raw==='unread')?'unread':'idle'
    }else {green=0;read=false}
    if(tracking){
      const notice=green&&!viewing?false:read&&(prev?.green||raw==='unread'||this.completions.has(key))?true:null
      this.remember(key,fingerprint,notice,now)
    }
    this.seen.set(k,{raw,green,read,viewing,finished,turn:r.turn,notice:r.notice,at:now})
  }
  // Some turns reuse an existing route. The catalog and active_chat_turns
  // can then stay unchanged until the next desktop sync. This client writes
  // a four-hour resume deadline earlier. Project only the composite key and
  // numeric timestamp in SQLite. Never return the credential or message data.
  chatStarts(scope,account,user,now){
    const starts=new Map()
    try{
      this.deadlines??=this.global.prepare(`SELECT j.key AS identity,
        json_extract(j.value,'$.expiresAtMs') AS deadline
        FROM settings AS s, json_each(s.value) AS j
        WHERE s.scope=? AND s.key='chatgpt-conversation-resume-tokens-v1'
        AND j.type='object'`)
      const expected=JSON.stringify([user,account])
      for(const {identity,deadline} of this.deadlines.all(scope)){
        if(!Number.isSafeInteger(deadline))continue
        let pair
        try{pair=JSON.parse(identity)}catch{continue}
        if(!Array.isArray(pair)||pair.length!==2||pair[0]!==expected||!uuid.test(pair[1]))continue
        const id=pair[1],at=deadline-4*3600000
        if(at>now+2000||now-at>3600000||this.hints.deleted.has(id))continue
        // Long Work follow-ups can reuse a prepared route. Beyond ten
        // minutes require that second signal, not a deadline alone.
        if(now-at>600000&&!this.hints.running.has(id))continue
        if(this.hints.workEnded(id,at))continue
        starts.set(id,at)
      }
    }catch{} // Optional on desktop builds without this field.
    return starts
  }
  // Match the desktop user's send / queue time even before the catalog
  // refreshes. A timestamp never creates a row, including after archive.
  recentRows(hosts,chatHost,activity,turns,now,starts){
    const rows=hosts.flatMap(h=>this.find.all(h))
    const index=new Map(rows.map(r=>[JSON.stringify([r.host,r.id]),r]))
    const promote=(h,id,ms)=>{
      if(!hosts.includes(h)||!uuid.test(id)||!Number.isFinite(ms)||ms<=0||ms>now+5000)return
      const key=JSON.stringify([h,id])
      let r=index.get(key)
      if(!r){
        r=this.findOne.get(h,id)
        if(!r)return
        rows.push(r);index.set(key,r)
      }
      r.at=Math.max(r.at,ms/1000)
    }
    for(const [key,ms] of Object.entries(activity)){
      let pair
      try{pair=JSON.parse(key)}catch{continue}
      if(Array.isArray(pair)&&pair.length===2)promote(pair[0],pair[1],ms)
    }
    for(const {thread_id:id,observed_at_ms:at} of turns){
      for(const h of hosts)promote(h,id,at)
    }
    for(const [id,at] of starts){
      const key=JSON.stringify([chatHost,id])
      const row=index.get(key)??this.findOne.get(chatHost,id)
      // The resume entry remains after completion. A newer catalog snapshot
      // always wins. Never create a slot from a timestamp or match a title.
      if(!row||row.source!=='chatgpt'||!(row.updated*1000<at))continue
      if(now-at>600000&&row.origin!=='tpp')continue
      if(!index.has(key)){index.set(key,row);rows.push(row)}
      row.at=Math.max(row.at,at/1000)
      row.live=true
      row.started=at
    }
    for(const id of this.hints.running.keys()){
      const at=this.hints.workStart(id,now)
      if(!at)continue
      promote(chatHost,id,at)
      const current=index.get(JSON.stringify([chatHost,id]))
      if(current?.source==='chatgpt')current.live=true
    }
    for(const r of rows)if(r.host!==chatHost){
      const start=this.hints.starts.get(r.id)
      if(start)r.at=Math.max(r.at,start/1000)
    }
    return rows.filter(r=>uuid.test(r.id)&&((r.host===chatHost)===(r.source==='chatgpt')))
  }
  read(focused=true){
    const owner=setting(this.global,'electron-renderer-content-owner')
    if(!/^[a-f0-9]{64}$/.test(owner))throw Error('account')
    const scope='electron-owner-atoms:'+owner
    const identities=Object.entries(setting(this.global,'space-page-pin-projection-owners-v1',scope)??{})
    if(identities.length!==1)throw Error('account')
    const [[account,user]]=identities
    const host='chatgpt:'+account+':'+user
    const allowed=setting(this.global,'electron-account-remote-preference:remote-connection-auto-connect-by-host-id:'+owner)??{}
    const hosts=['local',host,...Object.keys(allowed).filter(h=>remote.test(h)&&allowed[h]===true)]
    const bindings=setting(this.global,'client-thread-bindings-v1',scope)??{}
    const saved=setting(this.global,'desktop-last-route-v1',scope)
    const savedPath=(typeof saved==='string'?saved:saved?.route??'').replace(/%3A/ig,':')
    const now=Date.now()
    const turns=this.db.prepare('SELECT thread_id,observed_at_ms FROM active_chat_turns WHERE account_id=? AND user_id=? AND observed_at_ms>?').all(account,user,now-86400000)
    const active=new Set(turns.map(r=>r.thread_id))
    if(this.owner!==owner){this.hints=new Hints();this.earlyTurns=new Map();this.seen=new Map();this.remoteRuns=new Map();this.owner=owner}
    this.hints.tick()
    if(!this.hints.recentRoute)this.hints.rememberProject(savedPath)
    const recent=this.hints.recentRoute
    const path=recent && recent.at>=this.hints.started && now-recent.at<1650 ? recent.path : savedPath
    const selected=selectedId(path,bindings)
    const activity=setting(this.global,'thread-user-activity-times-v1',scope)??{}
    const starts=this.chatStarts(scope,account,user,now)
    const rows=this.recentRows(hosts,host,activity,turns,now,starts)
    // A binding written after our initial account snapshot is also a
    // new-chat signal if the window changed before the UI route was logged.
    if(this.bindingOwner===owner&&Object.keys(bindings).length<=Object.keys(this.previousBindings).length+6){
      for(const [key,id] of Object.entries(bindings)){
        if(key.startsWith('local-chatgpt:')&&uuid.test(key.slice(14))&&uuid.test(id)&&
          !(key in this.previousBindings)&&!this.hints.deleted.has(id)&&
          !this.hints.localChats.has(key))this.hints.localChats.set(key,now)
      }
    }
    this.bindingOwner=owner;this.previousBindings=bindings
    for(const [id,at] of this.hints.chatVisits)if(now-at>120000)this.hints.chatVisits.delete(id)
    this.hints.inFlight(rows,host,bindings,path,active,now)
    this.hints.chatBridge(rows,host,bindings,path,active,now)
    const unreadState=setting(this.global,'electron-thread-read-state-v1')?.unreadByIdentity??{}
    // Apply a read receipt only to an exact remote host and thread already
    // present in this account's allowed catalog. Never import IDs as slots.
    for(const r of rows)if(remote.test(r.host)){
      const unread=Object.values(unreadState).some(byHost=>Object.entries(byHost).some(
        ([h,ids])=>(h===r.host||h.startsWith(r.host+':'))&&Array.isArray(ids)&&ids.includes(r.id)))
      const start=this.hints.starts.get(r.id)
      let run=this.remoteRuns.get(r.id)
      if(start&&start!==run?.start){
        run={start,waitClear:!!run?.unread,done:false}
        this.remoteRuns.set(r.id,run)
      }
      if(!run){run={};this.remoteRuns.set(r.id,run)}
      run.unread=unread
      if(!unread)run.waitClear=false
      if(start){
        r.at=Math.max(r.at,start/1000)
        const finish=this.hints.events.get(r.id)
        if((unread&&!run.waitClear)||(finish?.at>=start&&['idle','unread','error'].includes(finish.value)))run.done=true
        if(!run.done&&now-start<3600000)r.live=true
      }
      r.remoteUnread=unread
    }
    for(const [k,v] of this.seen)if(now-v.at>1800000)this.seen.delete(k)
    // Keep a confirmed new foreground turn addressable after the user
    // switches away. Discard it when the catalog catches up or the turn ends.
    for(const id of this.earlyTurns.keys()){
      const early=this.earlyTurns.get(id)
      if(rows.some(r=>r.id===id)||this.hints.deleted.has(id)){
        this.earlyTurns.delete(id)
      }else if(!active.has(id)){
        if(early.source==='chatgpt'&&this.hints.chatVisits.has(id)){
          early.live=false
          early.finished??=now
          if(now-early.finished>15000)this.earlyTurns.delete(id)
        }else this.earlyTurns.delete(id)
      }else early.live=true
    }
    for(const {thread_id:id,observed_at_ms:at} of turns){
      const visited=now-(this.hints.chatVisits.get(id)??0)<60000
      if(!uuid.test(id)||(id!==selected&&!visited)||now-at>60000||rows.some(r=>r.id===id)||this.earlyTurns.has(id)||this.hints.deleted.has(id))continue
      const chat=visited||/^\/(?:g\/[^/]+\/)?c\//.test(path)
      if(!chat&&(!path.startsWith('/local/')||path.includes('hostId=')||path.includes('client-new-thread:')))continue
      this.earlyTurns.set(id,{id,host:chat?host:'local',source:chat?'chatgpt':'vscode',at:at/1000,updated:at/1000,
        title:chat?'New ChatGPT Conversation':'New Codex Conversation',live:true})
    }
    rows.push(...this.earlyTurns.values())
    this.hints.newCodex(rows,bindings,activity,hosts,now)
    rows.sort((a,b)=>b.at-a.at)
    const out=[],seen=new Set()
    for(const r of rows){
      const archive=this.hints.archived.get(r.id)
      if(seen.has(r.id)||this.hints.deleted.has(r.id)||archive?.hidden&&now-archive.at<90000)continue
      seen.add(r.id)
      const local=r.host==='local'?this.turn.get(r.id):null
      const selectedNow=selected===r.id||!!r.localKey&&path.split(/[?#]/)[0].endsWith('/'+r.localKey)
      const row={id:r.id,title:r.title,host:r.host===host?'chatgpt':r.host,kind:r.host===host?(r.origin==='tpp'?'work':'chatgpt'):'codex',selected:selectedNow}
      // Opening /c/<id> for a project chat causes an extra route transition
      // during activation. Use the same destination as the desktop sidebar.
      if(r.host===host&&projectID.test(r.project))row.project=this.hints.projectNames.get(r.project)??r.project
      if(r.localKey)row.localKey=r.localKey
      if(r.pending)row.pending=true
      let hint=this.hints.get(r.id,1000*r.updated,now,bindings)
      const workStart=r.host===host&&Math.max(r.started||0,this.hints.workStart(r.id,now)||0)
      if(workStart&&this.hints.events.get(r.id)?.at<workStart)hint=undefined
      const receipt=r.host==='local'?this.unread.get(r.id):null
      const event=this.hints.events.get(r.id)
      r.turn=local?.rollout_ordinal??this.hints.starts.get(r.id)
      r.notice=receipt?.first_unread_turn??(hint==='unread'?event?.at:r.remoteUnread||r.async===4?'unread':null)
      r.replayed=hint==='unread'&&event?.at<this.hints.started
      if(hint==='unread'&&receipt?.last_published_turn&&!receipt.first_unread_turn&&
         receipt.last_published_turn===this.hints.finishedTurns.get(r.id))hint=undefined
      row.status=status(r,{active:r.live||active.has(r.id),local:local?.status==='inProgress'&&(!active.has(r.id)&&now-1000*local.started_at>3600000)?undefined:local?.status,
        unread:r.remoteUnread||!!receipt?.first_unread_turn,event:hint})
      this.completion(r,row,focused,now)
      if(row.pending||route(row))out.push(row)
      if(out.length===6)break
    }
    if(setting(this.global,'electron-renderer-content-owner')!==owner)throw Error('account')
    return {owner,slots:out}
  }
  close(){for(const db of [this.history,this.state,this.db,this.global])db?.close()}
}
