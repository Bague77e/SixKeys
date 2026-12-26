import assert from 'node:assert/strict'
import fs from 'node:fs'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as delay} from 'node:timers/promises'
import {model,Press} from '../bridge/device.mjs'
import {route} from '../bridge/state.mjs'
const home=fs.mkdtempSync(process.cwd()+'/work/lab-input-')
const support=home+'/Library/Application Support/',folder=support+'SixKeys2/'
const input=support+'input/input_storage.json'
const device={serialNumber:'sample',deviceType:'creator_micro_v2_pro'}
const native={name:'Codex',layout:{
  keymap:[['KV_OAI_AG00','KV_OAI_AG01'],['KV_OAI_AG02','KV_OAI_AG03','KV_OAI_AG04','KV_OAI_AG05'],
    ['KV_OAI_ACT06','KV_OAI_ACT07','KV_OAI_ACT08','KV_OAI_ACT09'],['KV_OAI_ACT10','KV_OAI_ACT11','KV_OAI_ACT12']],
  encoders:[['KV_OAI_ENC_CC','KV_OAI_ENC_CW','KV_OAI_ENC_CLK']],joystick:{type:'VENDOR'}
}}
const record={device,profiles:[{layers:[native]}]}
assert.equal(model(record,0).original,1)
assert.throws(()=>model({profiles:[{layers:[native,{},{},{},{},{}]}]},0),/full/)
assert.throws(()=>model({profiles:[{layers:[native,{name:'SixKeys'}]}]},0),/changed/)
assert.throws(()=>model({profiles:[{layers:[]}]},0),/original/)
const press=new Press(),key={deviceId:1,identifier:'sixkeys.v2.agent.1',action:'click'},rows=[{id:'sample'}]
assert.equal(press.next(key,2,rows,true,0),null)
assert.equal(press.next(key,1,rows,false,1),null)
assert.equal(press.next(key,1,rows,false,260),rows[0])
assert.equal(press.next(key,1,rows,true,270),null)
const id='12345678-1234-1234-1234-123456789abc'
assert.equal(route({kind:'codex',id,host:'remote-control:env_demo'}),'codex://threads/'+id+'?hostId=remote-control%3Aenv_demo')
assert.equal(route({kind:'codex',id,host:'remote-control:env_demo&x=1'}),null)
assert.equal(route({kind:'work',id:id+'/invalid'}),null)
const mode=m=>fs.writeFileSync(home+'/mode',m)
const trace=()=>fs.readFileSync(home+'/trace','utf8')
fs.writeFileSync(home+'/trace','')
let child,events
function start(){
  events=[]
  child=spawn(process.execPath,['--no-warnings','--import','./tests/helpers/mock.mjs',
    process.env.TEST_BRIDGE||'bridge/service.mjs'],{env:{HOME:home,PATH:'/usr/bin:/bin'},stdio:['pipe','pipe','inherit','ipc']})
  createInterface({input:child.stdout}).on('line',s=>{assert(!s.includes('test-only-secret'));events.push(JSON.parse(s))})
}
const send=s=>child.stdin.write(s+'\n')
async function wait(code){
  const until=Date.now()+8500
  while(Date.now()<until){
    const i=events.findIndex(e=>e.code===code||Object.hasOwn(e,code))
    if(i>=0)return events.splice(0,i+1).at(-1)
    if(child.exitCode!==null)break
    await delay(25)
  }
  throw Error('Expected '+code+'; got '+events.map(e=>e.code+' '+(e.reason??'')).join(', '))
}
async function quit(){
  send('quit')
  const result=await wait('stopped')
  if(child.exitCode===null)await new Promise(r=>child.once('exit',r))
  assert.equal(child.exitCode,0)
  return result
}
try{
  mode('refuse')
  start()
  await delay(350)
  assert.equal(trace(),'')
  send('begin {"request":true}')
  assert.equal((await wait('error')).reason,'database')
  assert.equal(trace(),'')
  await quit()
  console.log('PASS no service connection before consent or without desktop storage')
  const db=home+'/.codex/'
  fs.mkdirSync(db+'sqlite',{recursive:true})
  fs.writeFileSync(db+'config.toml','codex-micro-single-tap-agent-keys=true')
  function sql(file,query){const conn=new DatabaseSync(db+file);conn.exec(query);conn.close()}
  const owner='a'.repeat(64)
  sql('.codex-global-state.sqlite',`CREATE TABLE settings(scope,key,value);
    INSERT INTO settings VALUES ('global','electron-renderer-content-owner','"${owner}"'),
    ('electron-owner-atoms:${owner}','space-page-pin-projection-owners-v1','{"a":"u"}')`)
  sql('sqlite/codex.db',`CREATE TABLE local_thread_catalog(thread_id,host_id,source_kind,source_recency_at,source_updated_at,chatgpt_async_status,conversation_origin,display_title,missing_candidate,thread_source,source_created_at);
    CREATE TABLE active_chat_turns(account_id,user_id,observed_at_ms,thread_id);
    INSERT INTO local_thread_catalog VALUES ('${id}','chatgpt:a:u','chatgpt',1,1,null,null,'Fictional hiking trip',0,null,1)`)
  sql('thread_history_1.sqlite','CREATE TABLE thread_turns(status,started_at,thread_id,rollout_ordinal)')
  sql('state_5.sqlite','CREATE TABLE thread_read_receipts(first_unread_turn,thread_id,last_published_turn)')
  fs.mkdirSync(support+'input',{recursive:true})
  fs.writeFileSync(input,JSON.stringify({collections:[{name:'devices',data:[record]}]}))
  start()
  send('begin {"request":true}')
  await wait('auth')
  const auth=folder+'input-access.json'
  assert(!fs.existsSync(auth))
  fs.mkdirSync(auth)
  mode('multiple');send('enable')
  await wait('authFile')
  assert(!fs.readdirSync(folder).some(file=>file.endsWith('.new')))
  fs.rmdirSync(auth)
  send('enable')
  await wait('ambiguous')
  assert.deepEqual(JSON.parse(fs.readFileSync(auth)),{applicationId:'sample',token:'test-only-secret'})
  assert.equal(fs.statSync(folder).mode&0o777,0o700)
  mode('offline');send('enable');await wait('device')
  mode('normal');send('enable')
  const offer=await wait('create')
  assert(!trace().includes('add'))
  fs.appendFileSync(input,' ')
  send('confirm '+offer.offer)
  const next=await wait('create')
  assert.notEqual(offer.offer,next.offer)
  assert(!trace().includes('add'))
  console.log('PASS access denial, storage failure, multiple devices, disconnect and stale approval')
  send('confirm '+next.offer)
  await wait('adding')
  await wait('active')
  assert.equal((await wait('url')).url,'https://chatgpt.com/c/'+id)
  send('lock');await wait('locked')
  send('slot 0 '+id);await delay(250)
  assert(!events.some(e=>e.url))
  send('unlock');await wait('active')
  send('native');await wait('native')
  assert(trace().includes('select 1'))
  assert.deepEqual(JSON.parse(fs.readFileSync(folder+'before.json')),record)
  const paired=JSON.parse(fs.readFileSync(input)).collections[0].data[0]
  assert.deepEqual(paired.profiles[0].layers[0],native)
  paired.profiles[0].layers.reverse()
  assert.equal(model(paired,0).layer,1)
  assert.equal(model(paired,0).original,2)
  paired.profiles[0].layers.push(paired.profiles[0].layers[0])
  assert.throws(()=>model(paired,0),/duplicate/)
  send('enable');await wait('active')
  assert.equal((await quit()).restored,true)
  assert(trace().endsWith('select 1\n'))
  for(const file of fs.readdirSync(folder)){
    if(file!=='input-access.json')assert(!/test-only-secret|Fictional hiking trip/.test(fs.readFileSync(folder+file,'utf8')))
    assert.equal(fs.statSync(folder+file).mode&0o777,0o600)
  }
  const begin='begin {"request":false}'
  fs.writeFileSync(auth,JSON.stringify({applicationId:'sample',token:'revoked'}))
  start();send(begin);await wait('auth')
  assert(!fs.existsSync(auth))
  send('enable');await wait('active');await quit()
  console.log('PASS local authorization, owner-only file, revoked token recovery and no credential in IPC')
  mode('other');start();send(begin);await wait('profile')
  mode('normal');send('enable');await wait('active');await quit()
  assert.equal(trace().split('add\n').length,2)
  mode('taps')
  const project='g-p-'+'a'.repeat(32)
  const projectLink='https://chatgpt.com/g/'+project+'-sample-project/c/'+id
  sql('sqlite/codex.db',`ALTER TABLE local_thread_catalog ADD COLUMN project_id TEXT;
    UPDATE local_thread_catalog SET project_id='${project}',conversation_origin='tpp'`)
  sql('.codex-global-state.sqlite',`INSERT INTO settings VALUES
    ('electron-owner-atoms:${owner}','desktop-last-route-v1','"/g/${project}-sample-project/c/${id}"')`)
  fs.writeFileSync(db+'config.toml','codex-micro-single-tap-agent-keys=false')
  start();send(begin);await wait('active')
  const tap=async()=>{child.send(1);await delay(125)}
  const changeFocus=async state=>{send(state);await delay(45)}
  await tap()
  assert(!events.some(e=>e.url),'first tap must not raise a background window')
  await tap()
  const opened=await wait('url')
  assert.equal(opened.foregroundOnly,false)
  assert.equal(opened.url,projectLink)
  assert.equal(events.filter(e=>e.url).length,0,'a double tap dispatches only once')
  await changeFocus('front')
  await tap()
  const switched=await wait('url')
  assert.equal(switched.foregroundOnly,true)
  assert.equal(switched.url,projectLink)
  sql('sqlite/codex.db',`UPDATE local_thread_catalog SET project_id='g-p-${'b'.repeat(32)}'`)
  await tap()
  assert.equal((await wait('url')).url,'https://chatgpt.com/g/g-p-'+'b'.repeat(32)+'/c/'+id)
  sql('sqlite/codex.db','UPDATE local_thread_catalog SET project_id=NULL')
  await tap()
  assert.equal((await wait('url')).url,'https://chatgpt.com/c/'+id)
  console.log('PASS direct Work project navigation, one URL per double tap, move and removal')
  await changeFocus('back')
  await tap()
  await changeFocus('front');await changeFocus('back')
  await tap()
  assert(!events.some(e=>e.url),'a focus transition cancels an incomplete double tap')
  await tap()
  assert.equal((await wait('url')).foregroundOnly,false)
  await quit()
  console.log('PASS background double tap, foreground single tap and reset after leaving ChatGPT')
  mode('bench')
  // Supply a recent heartbeat and both log files in the isolated test home.
  const today=new Date()
  const logDir=home+'/Library/Logs/com.openai.codex/'+[today.getFullYear(),today.getMonth()+1,today.getDate()].map(n=>String(n).padStart(2,'0')).join('/')
  fs.mkdirSync(logDir,{recursive:true})
  fs.mkdirSync(home+'/Library/Logs/input',{recursive:true})
  fs.writeFileSync(home+'/Library/Logs/input/main.log','')
  const heartbeat=()=>fs.appendFileSync(logDir+'/test-t0-log.log',new Date(Date.now()-3000).toISOString()+' info [CodexMicroService] args=["Received answer, id:",10,"method:","device.status"]\n')
  heartbeat()
  const keyIds=Array.from({length:6},(_,i)=>id.slice(0,-1)+String(i))
  const globalDB=new DatabaseSync(db+'.codex-global-state.sqlite')
  const catalogDB=new DatabaseSync(db+'sqlite/codex.db')
  // The child reads concurrently. Use the desktop journal mode and wait for brief locks.
  for(const db of [globalDB,catalogDB])db.exec('PRAGMA busy_timeout=2000; PRAGMA journal_mode=WAL')
  const setSetting=(key,v)=>{
    const val=JSON.stringify(v)
    const q=globalDB.prepare('update settings set value=? where key=?').run(val,key)
    if(!q.changes)globalDB.prepare('insert into settings values(?,?,?)').run('electron-owner-atoms:'+owner,key,val)
  }
  catalogDB.exec('delete from local_thread_catalog')
  for(const [i,cid] of keyIds.entries()){
    const h=i%3===2?'local':'chatgpt:a:u'
    catalogDB.prepare('insert into local_thread_catalog values(?,?,?,?,?,?,?,?,?,?,?,?)').run(cid,h,h==='local'?'vscode':'chatgpt',50-i,1,null,i%3===1?'tpp':null,'Sample '+i,0,null,1,i<3?project:null)
  }
  setSetting('desktop-last-route-v1','/c/'+keyIds[0])
  const lightEvents=[],links=[]
  const projectSlug=project+'-current-name'
  fs.appendFileSync(logDir+'/test-t0-log.log',new Date().toISOString()+' info IAB_LIFECYCLE received browser sidebar owner sync conversationId='+keyIds[0]+' ownerRoutePath=/g/'+projectSlug+'/c/'+keyIds[0]+'?test=discard windowId=1\n')
  start()
  child.on('message',m=>{if(m.light)lightEvents.push({...m.light,at:performance.now()})})
  createInterface({input:child.stdout}).on('line',line=>{
    const m=JSON.parse(line)
    if(m.url)links.push({url:m.url,at:performance.now()})
  })
  const until=async fn=>{
    const limit=performance.now()+3500
    while(!fn()){assert(performance.now()<limit,'missing lighting or link event');await delay(3)}
  }
  const stats=(name,ms)=>{
    ms.sort((a,b)=>a-b)
    console.log('PASS',name,'samples',ms.length,'p50/p95/max ms',...[.5,.95,1].map(q=>Number(ms[Math.ceil(ms.length*q)-1].toFixed(1))))
  }
  send('front');send(begin);await wait('active')
  await until(()=>lightEvents.length>=2)
  const inputTimes=[],changes=[],blue=[],complete=[]
  // Only this test child gets simulated key events. No links are opened.
  for(let i=0;i<36;i++){
    const k=i%6,at=performance.now()
    child.send(k+1)
    await until(()=>links.length>i)
    const base=k%3===2?'codex://threads/':k<2?'https://chatgpt.com/g/'+projectSlug+'/c/':'https://chatgpt.com/c/'
    assert.equal(links[i].url,base+keyIds[k])
    inputTimes.push(links[i].at-at)
    await delay(25)
  }
  assert.equal(links.length,36)
  stats('key to link dispatch across six keys',inputTimes)
  await delay(500)
  for(let i=1;i<=24;i++){
    const k=i%6
    const at=performance.now()
    setSetting('desktop-last-route-v1',(k%3===2?'/local/':'/c/')+keyIds[k])
    const update=()=>lightEvents.find(e=>e.at>=at&&e.effect===4&&e.identifier==='sixkeys.v2.agent.'+(k+1))
    await until(update)
    changes.push(update().at-at)
    await delay(335)
  }
  stats('route to selected-key dispatch',changes)
  await delay(400)
  heartbeat()
  for(let i=0;i<20;i++){
    const k=i%2
    const target=keyIds[k]
    const at=performance.now()
    const composite=JSON.stringify([JSON.stringify(['u','a']),target])
    setSetting('chatgpt-conversation-resume-tokens-v1',{[composite]:{expiresAtMs:Date.now()+14400000}})
    const update=(t,color)=>lightEvents.find(e=>e.at>=t&&e.color===color&&e.identifier==='sixkeys.v2.agent.1')
    await until(()=>update(at,3166206))
    blue.push(update(at,3166206).at-at)
    await delay(310)
    const end=performance.now()
    catalogDB.prepare('update local_thread_catalog set source_recency_at=?,source_updated_at=? where thread_id=?').run(Date.now()/1000,Date.now()/1000,target)
    await until(()=>update(end,65356))
    complete.push(update(end,65356).at-end)
    await delay(350)
  }
  stats('chat start to blue dispatch',blue)
  stats('chat completion to green dispatch',complete)
  assert.equal((await quit()).restored,true)
  // A dropped BLE answer must not block navigation for the 10 s RPC timeout.
  mode('stall')
  start()
  let busy=false,recovered=false
  child.on('message',m=>{if(m.busy)busy=true;if(m.recovered)recovered=true})
  send('front');send(begin);const initial=(await wait('active')).items
  await until(()=>busy)
  const stallStart=performance.now(),latencies=[]
  for(let i=0;i<12;i++){
    const k=i%6
    const current=initial
    const at=performance.now()
    child.send(k+1)
    const event=await wait('url')
    assert.equal(event.url.split('/').at(-1),current[k].id)
    latencies.push(performance.now()-at)
    assert(!recovered && latencies.at(-1)<1000)
    await delay(550)
  }
  const untilRecovery=stallStart+15000
  while(!recovered&&performance.now()<untilRecovery)await delay(30)
  assert(recovered&&performance.now()-stallStart>=9900)
  stats('links during a 10 s lighting timeout with successful recovery',latencies)
  assert.equal((await quit()).restored,true)
  catalogDB.close();globalDB.close()
  mode('normal')
  fs.writeFileSync(db+'config.toml','codex-micro-single-tap-agent-keys=true')
  fs.unlinkSync(folder+'layer.json')
  start();send(begin)
  const reuse=await wait('bind')
  assert.equal((await quit()).restored,true)
  assert(reuse.offer)
  assert.equal(trace().split('add\n').length,2)
  fs.writeFileSync(db+'config.toml','codex-micro-agent-source="pinned"')
  start();send(begin);await wait('settings');await quit()
  fs.writeFileSync(db+'config.toml','codex-micro-single-tap-agent-keys=true')
  sql('.codex-global-state.sqlite',`UPDATE settings SET value='{"a":"u","b":"v"}' WHERE key='space-page-pin-projection-owners-v1'`)
  start();send(begin);assert.equal((await wait('error')).reason,'account');await quit()
  sql('state_5.sqlite','DROP TABLE thread_read_receipts')
  start();send(begin);assert.equal((await wait('error')).reason,'schema');await quit()
  assert.equal(trace().split('add\n').length,2)
  console.log('PASS unsupported sources, ambiguous account and missing schema fail closed')
  console.log('PASS binding, native preservation, key navigation, lock, restore, restart, moved layer and credential redaction')
}finally{
  if(child?.exitCode===null)child.kill('SIGKILL')
  fs.rmSync(home,{recursive:true,force:true})
}
