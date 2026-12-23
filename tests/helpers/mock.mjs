// Only the test child loads this shim. No socket or physical device is used.
import {registerHooks} from 'node:module'
import {EventEmitter} from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import assert from 'node:assert/strict'
const home=os.homedir()
assert(home.startsWith(process.cwd()+'/work/lab-input-'))
const file=home+'/Library/Application Support/input/input_storage.json'
registerHooks({resolve(specifier,context,next){
  if(specifier==='./kit/dist/index.js')return {shortCircuit:true,url:import.meta.url}
  return next(specifier,context)
}})
let layer=1
const mode=()=>fs.readFileSync(home+'/mode','utf8')
const trace=event=>fs.appendFileSync(home+'/trace',event+'\n')
export class InputClient extends EventEmitter{
  async connect(){
    trace('connect');this.connected=true
    if(['taps','bench','stall'].includes(mode())){
      process.on('message',number=>this.emit('keyTriggered',{
        deviceId:1,identifier:'sixkeys.v2.agent.'+number,action:'click'
      }))
    }
  }
  async close(){this.connected=false;this.emit('disconnected')}
  async requestAuthorization(){
    if(mode()==='refuse')throw Error('denied')
    return {applicationId:'sample',token:'test-only-secret'}
  }
  async authenticate(pair){
    if(pair.token==='revoked')throw Object.assign(Error('revoked'),{code:-32001})
    assert.equal(pair.token,'test-only-secret')
  }
  async getDevices(){
    return Array.from({length:mode()==='multiple'?2:mode()==='offline'?0:1},(_,i)=>({id:i+1,deviceType:'creator_micro_v2_pro'}))
  }
  async getDeviceInfo(){
    return {deviceType:'creator_micro_v2_pro',layoutType:'universal',serialNumber:mode()==='other'?'unknown':'sample',
      deviceStatus:{selectedLayerIndex:layer,selectedProfileIndex:0}}
  }
  async addLayer({definition:d}){
    trace('add')
    const x=JSON.parse(fs.readFileSync(file)),r=x.collections[0].data[0]
    r.smartActions=d.smartActions
    const l=d.layer.layout
    const unwrap=rows=>rows.map(row=>row.map(x=>x.keycode))
    r.profiles[0].layers.push({name:'SixKeys',layout:{keymap:unwrap(l.base),encoders:unwrap(l.encoders),joystick:l.joystick}})
    fs.writeFileSync(file,JSON.stringify(x))
    return {added:true}
  }
  async setActiveProfileLayer({layerIndex}){trace('select '+layerIndex);layer=layerIndex;return {changed:true}}
  async setKeyLighting(value){
    assert.equal(layer,2)
    trace('light')
    if(mode()==='stall'){
      if(!this.stalled){
        this.stalled=true
        process.send({busy:true})
        await new Promise(resolve=>setTimeout(resolve,10000))
        throw Error('device timeout')
      }
      process.send({recovered:true})
      return {applied:true}
    }
    if(mode()==='bench'){process.send({light:value});return {applied:true}}
    if(!this.pressed&&mode()!=='taps'){
      this.pressed=true
      setTimeout(()=>this.emit('keyTriggered',{deviceId:1,identifier:'sixkeys.v2.agent.1',action:'press'}),60)
    }
    return {applied:true}
  }
}
