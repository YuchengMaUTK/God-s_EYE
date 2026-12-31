// The application sees only frames. We read the public lesson prompts as a
// learner would, turn the fixture cube and compare the stored replay to it.
import assert from 'node:assert/strict'
import {run,pause} from '../../test/edge.mjs'
import {loadSix,approveSix} from './face-camera.mjs'
import {scrambled} from './motion.mjs'
import {back,home,names,play,slot,turn} from '../cube.mjs'
import {key,unpack} from '../learner.mjs'

await run('dist/GodsEye-Coach.html',async page=>{
  page.setDefaultTimeout(18000)
  await page.setViewport({width:1280,height:720})
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).sessions[0],key)
  const step=()=>page.$eval('#crossLesson',el=>({
    phase:el.dataset.phase,expected:el.dataset.expected||'',target:el.dataset.target
  }))
  const checkStream=async()=>assert(await page.evaluate(()=>
    mock.active&&calls.length===1&&calls[0].audio===false&&
    document.getElementById('live').srcObject===mock))
  const cueHidden=()=>page.$eval('#crossCue',el=>el.hidden)
  const aligned=(s,id)=>slot(id).cells.every(i=>s[i]===home[i])
  let state=scrambled
  async function twist(move){
    assert.match(move,/^[URFDLB]['2]?$/)
    const before=(await read()).seq.length,next=turn(state,move)
    await page.evaluate(async({state,move,next})=>{
      for(const amount of [.25,.5,.75]){
        window.current={state,move,amount,yaw:.55,pitch:.48,s:665}
        await new Promise(resolve=>setTimeout(resolve,95))
      }
      window.current={state:next,yaw:.55,pitch:.48,s:665}
    },{state,move,next})
    // A half turn can appear as two separate quarter turns.
    await page.waitForFunction((k,n)=>JSON.parse(localStorage.getItem(k)).sessions[0].seq.length>n,
      {timeout:6500},key,before)
    await pause(420)
    const saved=await read()
    assert.equal(play(saved.start,unpack(saved.seq)),next,'recorded state after '+move)
    state=next
    console.log(move,await step())
  }
  await loadSix(page,scrambled)
  await approveSix(page)
  await page.waitForSelector('#d0Exit',{visible:true})
  await page.waitForFunction(()=>document.getElementById('trackStatus').textContent==='跟踪中')
  await page.click('#d0Exit')
  await page.waitForSelector('#crossLesson[data-phase=guide]',{visible:true})
  await checkStream()
  assert.equal((await read()).start,scrambled)
  const initial=await step()
  assert.match(initial.target,/^U[FRBL]$/)
  assert(!aligned(state,initial.target))
  assert(await cueHidden())
  await page.screenshot({path:'assets/coach/cross-live.png'})
  await page.click('#crossFace')
  await page.waitForSelector('#crossCue',{visible:true})
  assert((await page.$eval('#crossCue',el=>el.textContent)).includes(names[initial.expected[0]]))
  const forward=[],rewind=[]
  for(const [phase,moves] of [['guide',forward],['rewind',rewind]]){
    while((await step()).phase===phase){
      const {expected,target}=await step()
      assert.equal(target,initial.target)
      assert(moves.length<12,'lesson did not progress')
      moves.push(expected)
      await twist(expected)
      assert(await cueHidden(),'one-step face reveal must clear automatically')
    }
    assert(moves.length>0)
    if(phase==='guide'){
      assert(aligned(state,initial.target))
      assert.equal((await step()).phase,'rewind')
    }
  }
  assert.deepEqual(rewind,back(forward))
  assert.equal(state,scrambled)
  assert.deepEqual(await step(),{phase:'explore',expected:'',target:initial.target})
  await checkStream()
  for(const m of forward){
    assert.equal((await step()).expected,'')
    await twist(m)
  }
  assert(aligned(state,initial.target))
  await page.waitForFunction(id=>{
    const el=document.getElementById('crossLesson')
    return el.dataset.phase==='guide'&&el.dataset.target!==id
  },{},initial.target)
  await checkStream()
  await page.click('#crossExit')
  await page.waitForSelector('#crossLesson',{hidden:true})
  await page.waitForSelector('[data-source=live] #trackPanel',{visible:true})
  await checkStream()
  await page.click('#camOff')
  assert(!await page.evaluate(()=>mock.active))
  console.log('PASS single stream: six photos, letter-only guide, optional centre cue, full rewind, independent solve, next edge, normal practice')
})
