import fs from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import os from 'node:os'
import path from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {assertLayerDefinition} from './kit/dist/validation.js'

const support=path.join(os.homedir(),'Library/Application Support')
export const root=path.join(support,'SixKeys2')
export const input=path.join(support,'input/input_storage.json')
const ids=Array.from({length:6},(_,i)=>'sixkeys.v2.agent.'+(i+1))
const keys=Array.from({length:6},(_,i)=>'KV_OAI_AG0'+i)
export const color={working:3166206,unread:65356,idle:0xffffff,attention:0xff6d00,error:0xff0033,off:0}
export const types=['creator_micro_v2_base','creator_micro_v2_pro','codex_micro']
export function storage(){
  return JSON.parse(fs.readFileSync(input,'utf8')).collections.find(c=>c.name==='devices').data
}
export function model(record,index){
  const layers=record?.profiles?.[index]?.layers??[]
  const original=layers.filter(l=>same(l.layout?.keymap?.slice(0,2).flat(),keys))
  if(original.length!==1)throw Error('original')
  const source=original[0]
  const controls=source.layout.keymap.slice(2)
  if(!same(controls,[['KV_OAI_ACT06','KV_OAI_ACT07','KV_OAI_ACT08','KV_OAI_ACT09'],['KV_OAI_ACT10','KV_OAI_ACT11','KV_OAI_ACT12']])||
    !same(source.layout.encoders,[['KV_OAI_ENC_CC','KV_OAI_ENC_CW','KV_OAI_ENC_CLK']])||
    source.layout.joystick?.type!=='VENDOR')throw Error('layout')
  // Input keeps the original object ID across a reorder. On the wire it uses
  // one-based positions, so use action identities to find the layer first.
  const mapped=new Map((record.smartActions??[]).filter(a=>a.type==='API')
    .map(a=>['SA_'+a.id,a.payload?.id]))
  const existing=layers.filter(l=>same(l.layout?.keymap?.slice(0,2).flat().map(k=>mapped.get(k)),ids))
  if(existing.length>1)throw Error('duplicate')
  if(existing.length){
    const l=existing[0].layout
    if(!same(l.keymap.slice(2),controls)||!same(l.encoders,source.layout.encoders)||!same(l.joystick,source.layout.joystick))throw Error('changed')
  }else if(layers.some(l=>l.name==='SixKeys'))throw Error('changed')
  if(!existing.length&&layers.length>=6)throw Error('full')
  const rows=[['SA_1','SA_2'],['SA_3','SA_4','SA_5','SA_6'],...controls]
  const wrap=matrix=>matrix.map(row=>row.map(keycode=>({keycode})))
  const definition={id:21746,name:'SixKeys',os:[0],keyboardLayoutTypes:['universal'],devices:types,
    layer:{id:0,name:'SixKeys',os:0,color:'#306FFE',layout:{
      base:wrap(rows),encoders:wrap(source.layout.encoders),joystick:structuredClone(source.layout.joystick)
    }},actions:[],multiactions:[],actionGroups:[],multiactionGroups:[],
    smartActions:ids.map((id,i)=>({id:i+1,name:'SixKeys '+(i+1),type:'API',payload:{id}})),
    smartActionGroups:[{id:1,name:'SixKeys',actionIds:[1,2,3,4,5,6],color:'#306FFE'}]}
  assertLayerDefinition(definition)
  return {definition,original:layers.indexOf(source)+1,layer:existing.length?layers.indexOf(existing[0])+1:null,index}
}
export function getModel(info,index){
  if(!types.includes(info.deviceType)||!info.serialNumber||info.layoutType!=='universal')throw Error('device')
  const record=storage().find(r=>r.device.serialNumber===info.serialNumber&&r.device.deviceType===info.deviceType)
  if(!record)throw Error('storage')
  return model(record,index)
}
export function lighting(rows,brightness){
  return ids.map((_,i)=>{
    const status=rows?.[i]?.status??'off'
    const pulse=!!(rows?.[i]?.selected||rows?.[i]?.pulsing)
    if(brightness===0||status==='off')return {color:0,effect:0,brightness:0,speed:0}
    return {color:color[status],effect:pulse?4:1,brightness,speed:pulse?0.4:0}
  })
}
export class Lights {
  sent=[]; requests=0; nextAt=0; usb=false
  activatedAt=0
  readyAt(now){
    // One BLE refresh arrived 933 ms after layer activation and collided
    // with the second group. Keep the initial pulse, then leave the first
    // second boundary free. The service checks both queues again on wake.
    const elapsed=now-this.activatedAt
    if(!this.usb&&this.activatedAt&&elapsed>=700&&elapsed<1150)
      return Math.max(this.nextAt,this.activatedAt+1150)
    return this.nextAt
  }
  async apply(client,deviceId,desired,valid=()=>true,available=()=>true,one=false){
    const groups=new Map()
    for(const [i,data] of desired.entries()){
      const k=JSON.stringify(data)
      if(this.sent[i]===k)continue
      if(!groups.has(k))groups.set(k,[])
      groups.get(k).push(i)
    }
    // Clear a stale completion before moving the selection effect, especially
    // if the same press and a new message changed the order of two keys.
    const rank=([key,slots])=>{
      const x=JSON.parse(key)
      if(x.color!==color.unread&&slots.some(i=>this.sent[i]&&JSON.parse(this.sent[i]).color===color.unread))return -1
      // A reordered conversation can change both completion color and
      // selection. Send the color before a pulse-only update on a different key.
      if(x.color!==color.idle&&x.color!==color.off&&
        slots.some(i=>this.sent[i]&&JSON.parse(this.sent[i]).color!==x.color))return x.effect===4?0:1
      return x.effect===4?2:x.color===color.working||x.color===color.unread?3:4
    }
    for(const [k,slots] of [...groups].sort((a,b)=>rank(a)-rank(b))){
      if(this.nextAt>Date.now())await delay(this.nextAt-Date.now())
      if(!valid()||!available())return false
      // Leave 5 ms of headroom over InputKit’s per-device rate limits.
      this.nextAt=Date.now()+(this.usb?175:255)
      const identifier=slots.length===1?ids[slots[0]]:'sixkeys\\.v2\\.agent\\.['+slots.map(i=>i+1).join('')+']'
      try{
        const result=await client.setKeyLighting({deviceId,identifier,isRegex:slots.length>1,...JSON.parse(k)})
        if(!result?.applied)throw Error('light')
      }catch(e){
        // Reconcile just the uncertain keys. A timeout must not force a full
        // six-key replay on top of the native client's own recovery traffic.
        for(const i of slots)delete this.sent[i]
        throw e
      }
      if(!valid())return false
      this.requests++
      for(const i of slots)this.sent[i]=k
      if(one)break
    }
    return true
  }
}
export class Press {
  down=new Map(); recent=null; first=null
  resetSequence(){this.first=null}
  next(e,deviceId,rows,single,now=Date.now()){
    const i=ids.indexOf(e.identifier)
    if(i===-1||e.deviceId!==deviceId)return null
    if(e.action==='release'){this.down.delete(i);return null}
    if(!['click','press'].includes(e.action)||!rows[i])return null
    const last=this.down.get(i)
    if(last!=null&&now-last<1800)return null
    if(e.action==='press')this.down.set(i,now)
    if(this.recent?.i===i&&now-this.recent.at<85)return null
    if(this.recent?.i===i&&this.recent.action!==e.action&&now-this.recent.at<320)return null
    const row=rows[i]
    // Some firmware emits a click as well as press/release for a single tap.
    // Debounce both halves of the pair, including the first background tap.
    const prev=this.first
    this.recent={i,at:now,action:e.action}
    this.first=null
    if(!single && (prev?.i!==i||prev.id!==row.id||prev.host!==row.host||now-prev.at>350)){
      this.first={i,id:row.id,host:row.host,at:now}
      return null
    }
    return row
  }
}
