import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
const base=process.env.TEST_BRIDGE?pathToFileURL(process.env.TEST_BRIDGE):new URL('../bridge/service.mjs',import.meta.url)
const {Press}=await import(new URL('./device.mjs',base))
const rows=[{id:'a',host:'chatgpt'},{id:'b',host:'local'}]
const press=new Press()
function tap(at,single=false,key=1,action='click',slots=rows){
  return press.next({identifier:'sixkeys.v2.agent.'+key,deviceId:1,action},1,slots,single,at)
}
assert.equal(tap(0),null)
assert.equal(tap(350),rows[0])
assert.equal(tap(800),null)
assert.equal(tap(1151),null)
press.resetSequence()
assert.equal(tap(1300),null)
assert.equal(tap(1400,false,2),null)
assert.equal(tap(1500,false,2,'click',[rows[0],{...rows[1],host:'elsewhere'}]),null)
assert.equal(tap(1700,true,1),rows[0])
assert.equal(tap(1702,true,2),rows[1])
assert.equal(tap(2200,false,1,'press'),null)
assert.equal(tap(2240,false,1,'release'),null)
assert.equal(tap(2300,false,1,'click'),null)
assert.equal(tap(2420,false,1,'press'),rows[0])
assert.equal(tap(2450,false,1,'release'),null)
assert.equal(tap(2460,false,1,'click'),null)
assert.equal(tap(3000,true,1,'press'),rows[0])
assert.equal(tap(3040,true,1,'release'),null)
assert.equal(tap(3100,true,1,'click'),null)
console.log('PASS tap timing, exact host, different keys and press/release/click deduplication')
