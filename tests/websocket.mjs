// Exercise V8 + the built-in WebSocket client, not just the presence of its constructor.
import {strict as assert} from 'node:assert'
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {pathToFileURL} from 'node:url'
const bridge=process.env.TEST_BRIDGE ? pathToFileURL(process.env.TEST_BRIDGE) : new URL('../bridge/service.mjs',import.meta.url)
const {InputClient}=await import(new URL('./kit/dist/index.js',bridge))
const server=createServer()
const sockets=new Set()
let upgrades=0
server.on('connection',socket=>{
  sockets.add(socket)
  socket.on('close',()=>sockets.delete(socket))
  socket.on('error',()=>{})
})
server.on('upgrade',(req,socket)=>{
  assert.equal(req.url,'/input')
  assert.equal(req.headers.upgrade,'websocket')
  const accept=createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
  upgrades++
  socket.write(['HTTP/1.1 101 Switching Protocols','Upgrade: websocket','Connection: Upgrade',
    'Sec-WebSocket-Accept: '+accept,'',''].join('\r\n'))
  socket.once('data',()=>socket.end(Buffer.from([0x88,0])))
})
server.listen(0,'127.0.0.1')
await once(server,'listening')
const c=new InputClient({applicationName:'SixKeys',port:server.address().port})
try{
  await c.connect()
  assert(c.connected)
  assert.equal(upgrades,1)
  await c.close()
  console.log('PASS signed-runtime compatible InputKit WebSocket handshake')
}finally{
  for(const socket of sockets)socket.destroy()
  server.close()
}
