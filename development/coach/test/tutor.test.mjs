import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {home,turn,plan,courseNames,tracks,stageSample} from '../cube.mjs'
import {makeInput,requestTutor} from '../tutor.mjs'
import {coachServer} from '../server.mjs'

const draft={state:turn(home,'F'),method:0,selected:'UF',recent:['F'],focus:['UF'],question:'白绿棱块在哪里？',history:[]}
const key='in-memory-test-fixture'
test('Prompt keeps the active lesson when the inverse temporarily starts from a solved cube',()=>{
  const lesson={stage:3,phase:'rewind'}
  const r=makeInput({...draft,method:1,state:home,lesson})
  const data=JSON.parse(r.input.at(-2).content.split('\n')[1])
  assert.equal(data.阶段,'PLL 顶层排列')
  assert.equal(data.当前环节,'回退')
  for(const bad of [null,{stage:4,phase:'guide'},{stage:0,phase:'raw prompt'}]){
    assert.throws(()=>makeInput({...draft,method:1,lesson:bad}))
  }
})
const payload={status:'completed',output:[
  {type:'reasoning',content:[{type:'output_text',text:'hidden'}]},
  {type:'message',role:'assistant',phase:'commentary',content:[{type:'output_text',text:'hold'}]},
  {type:'message',role:'assistant',content:[{type:'output_text',text:'白绿棱在右前方。'}]}
]}
test('Verified state, focal cubie, six faces and recent moves in a single request',async()=>{
  let count=0
  const mock=async(url,options)=>{
    count++
    assert.equal(url,'https://api.openai.com/v1/responses')
    assert.equal(options.headers.authorization,'Bearer '+key)
    const request=JSON.parse(options.body)
    assert.equal(request.model,'gpt-6.3-astra')
    assert.equal(request.reasoning.effort,'medium')
    assert.equal(request.store,false)
    assert(!options.body.includes('never-include'))
    assert.equal(request.input.at(-1).content,draft.question)
    const facts=JSON.parse(request.input.at(-2).content.split('\n')[1])
    assert.equal(facts.阶段,'白色十字')
    assert.deepEqual(facts.点选,facts.当前关注[0])
    assert.equal(facts.点选.小块,'白绿棱块')
    assert.equal(facts.点选.朝向.find(k=>k.startsWith('白')),'白朝右')
    assert.deepEqual(facts.最近转动,['F'])
    assert.equal(Object.keys(facts.六面贴纸).length,6)
    return Response.json(payload)
  }
  const info=await requestTutor({...draft,person:'never-include',frame:'never-include',model:'override',
    history:[{q:'这是什么？',a:'看看棱块。',label:'never-include'}]},{key,send:mock})
  assert.deepEqual(info,{status:200,answer:'白绿棱在右前方。'})
  assert.equal(count,1)
})
test('Highlights in both courses are legal; the solved state has no focus',()=>{
  for(const [method,route] of tracks.entries()){
    for(const [i,step] of route.entries()){
      const state=stageSample(i,method,draft.state)
      const req=makeInput({...draft,state,method,focus:plan(state,method).focus})
      assert(req.input.at(-2).content.includes(courseNames[method]))
      assert(req.input.at(-2).content.includes(step.label))
    }
  }
  const req=makeInput({...draft,state:home,selected:'U',focus:[]})
  assert(req.input.at(-2).content.includes('54/54'))
})
test('Reject invalid state, unseen identity, excessive text or turns before networking',async()=>{
  let calls=0
  const send=()=>{calls++;throw Error()}
  for(const record of [{state:'X'.repeat(54)},{focus:['UD']},{selected:'FB'},{question:' '.repeat(1500)},
    {method:5},{recent:['U','R','F','L','B','D','U']},{recent:['R4']},{history:[{}]}]){
    assert.equal((await requestTutor({...draft,...record},{key,send})).status,400)
  }
  assert.equal((await requestTutor(draft,{send})).error,'not_configured')
  assert.equal(calls,0)
})
test('Do not leak diagnostic content or render incomplete replies',async()=>{
  for(const [status,what] of [[401,'access'],[403,'access'],[404,'model'],[429,'limit'],[500,'unavailable']]){
    const x=await requestTutor(draft,{key,send:async()=>new Response(key,{status})})
    assert.deepEqual(x,{status:502,error:what})
  }
  const truncated=await requestTutor(draft,{key,send:async()=>Response.json({...payload,status:'incomplete'})})
  assert.deepEqual(truncated,{status:502,error:'incomplete'})
  assert.deepEqual(await requestTutor(draft,{key,send:async()=>{throw new Error(key)}}),{status:502,error:'unavailable'})
})
test('Local tutor accepts same-origin page token only and never exposes the server key',async t=>{
  const html='<head>connect-src blob:;</head>'
  let calls=0
  const server=coachServer({html,key,send:async()=>{calls++;return Response.json(payload)}})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();server.closeAllConnections()})
  const origin='http://127.0.0.1:'+server.address().port
  const page=await (await fetch(origin)).text()
  assert(!page.includes(key))
  assert.match(page,/connect-src blob: 'self';/)
  assert.equal((await fetch(origin+'/.env.local')).status,404)
  const token=page.match(/name="coach-session" content="(\w+)"/)[1]
  const post=(headers={},body=JSON.stringify(draft))=>fetch(origin+'/api/coach',{method:'POST',headers:{
    'Content-Type':'application/json','X-Coach-Session':token,Origin:origin,...headers},body})
  assert.equal((await post({'X-Coach-Session':'wrong'})).status,403)
  assert.equal((await post({Origin:'https://example.org'})).status,403)
  assert.equal((await post({'Content-Type':'text/plain'})).status,415)
  assert.equal((await post({},'{')).status,400)
  assert.equal((await post({},'x'.repeat(16385))).status,413)
  assert.equal(calls,0)
  assert.deepEqual(await (await post()).json(),{answer:'白绿棱在右前方。'})
  assert.equal(calls,1)
})
