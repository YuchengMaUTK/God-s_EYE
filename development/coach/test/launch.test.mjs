import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {launch,probe} from '../launch.mjs'
import {coachServer} from '../server.mjs'

async function withService(server,fn){
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port
  try{await fn(url)}finally{
    await new Promise(done=>server.close(done))
  }
  assert.equal(await probe(url),'offline')
}
test('Desktop opener reuses a running coach and never fetches the model or the session token',async()=>{
  const methods=[]
  const server=coachServer({html:'<head>connect-src blob:;</head>'})
  server.on('request',r=>methods.push(r.method))
  await withService(server,async url=>{
    let opened=''
    assert.equal(await launch({status:()=>probe(url),boot:()=>assert.fail(),open:u=>opened=u}),'reused')
    assert.equal(opened,'http://127.0.0.1:8733/#scan')
    assert.deepEqual(methods,['HEAD'])
  })
})
test('Desktop opener waits for cold startup and opens once',async()=>{
  const events=[],steps=['offline','offline','ready']
  assert.equal(await launch({status:()=>steps.shift(),boot:()=>events.push('boot'),open:u=>events.push(u)}),'started')
  assert.deepEqual(events,['boot','http://127.0.0.1:8733/#scan'])
})
test('Recognises a previous release by title, refuses unrelated pages and redirects',async()=>{
  let title='智能陪练 · God’s Eye',redirect=false
  await withService(createServer((req,res)=>{
    if(redirect){res.writeHead(302,{Location:'/'});res.end();return}
    if(req.method==='HEAD'){res.writeHead(404);res.end();return}
    res.end('<head><title>'+title+'</title></head>')
  }),async url=>{
    assert.equal(await probe(url),'ready')
    title='A different application'
    for(const r of [false,true]){
      redirect=r
      await assert.rejects(launch({status:()=>probe(url),boot:()=>assert.fail(),open:()=>assert.fail()}),/occupied/)
    }
  })
})
