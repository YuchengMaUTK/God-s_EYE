// A short solve from a physical six-face scan (simulated camera). Exercise
// a real F2L slot, skip an already completed OLL, and finish through PLL.
// The page receives only RGB frames and the user's clicks.
import assert from 'node:assert/strict'
import {run,pause} from '../../test/edge.mjs'
import {loadSix,approveSix} from './face-camera.mjs'
import {home,play,list,turn,back,stageOf} from '../cube.mjs'
import {key,unpack} from '../learner.mjs'

await run('dist/GodsEye-Coach.html',async page=>{
  page.setDefaultTimeout(22000)
  await page.setViewport({width:1280,height:720})
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).sessions[0],key)
  const data=()=>page.$eval('#crossLesson',el=>({...el.dataset}))
  const active=()=>page.evaluate(()=>mock.active&&calls.length===1&&document.getElementById('live').srcObject===mock)
  let s=play(home,list("D R D R'"))
  await loadSix(page,s)
  await approveSix(page)
  await page.waitForSelector('#d0Exit',{visible:true})
  await page.waitForFunction(()=>document.getElementById('trackStatus').textContent==='跟踪中')
  await page.click('#d0Exit')
  assert.equal((await read()).start,s)
  assert.equal((await data()).stage,'1')
  await page.click('.lessonName')
  await page.click('[data-method="1"]')
  assert.equal((await read()).start,s)
  assert.equal((await data()).method,'1')
  await page.click('#practiceCases')
  assert.equal(await page.$('#startCase'),null)
  await page.click('#quit')
  assert(await active())
  const grip={yaw:.51,pitch:-.46,s:641}
  await page.evaluate(({state,grip})=>window.current={state,...grip},{state:s,grip})
  await pause(1200)
  async function rotate(move){
    const n=(await read()).seq.length
    const next=turn(s,move)
    await page.evaluate(async({grip,state,next,move})=>{
      for(const amount of [.2,.4,.6,.8]){
        window.current={state,move,amount,...grip}
        await new Promise(ok=>setTimeout(ok,105))
      }
      window.current={state:next,...grip}
    },{grip,state:s,next,move})
    try{
      await page.waitForFunction((k,n)=>JSON.parse(localStorage.getItem(k)).sessions[0].seq.length>n,
        {timeout:8000},key,n)
      await pause(500)
      const r=await read()
      assert.equal(play(r.start,unpack(r.seq)),next)
      s=next
    }catch(e){
      console.log('Unexpected recognition',move,unpack((await read()).seq))
      await page.screenshot({path:'assets/coach/course-unexpected.png'})
      throw e
    }
  }
  for(const stage of [1,3]){
    assert.equal(stageOf(s,1),stage)
    assert.equal((await data()).stage,String(stage))
    await page.screenshot({path:'assets/coach/course-camera-'+stage+'.png'})
    const origin=s,guide=[],undo=[]
    for(const [phase,steps] of [['guide',guide],['rewind',undo]]){
      while((await data()).phase===phase){
        const m=(await data()).expected
        assert(m&&steps.length<=10)
        steps.push(m)
        await rotate(m)
        assert(await active())
      }
      if(phase==='guide'&&stage===3){
        assert.equal(s,home)
        assert.equal((await read()).done,false)
      }
    }
    assert.equal(s,origin)
    assert.deepEqual(undo,back(guide))
    for(const m of guide){
      assert.equal((await data()).phase,'explore')
      assert.equal((await data()).expected,'')
      await rotate(m)
    }
    await page.waitForSelector('#nextLesson',{visible:true})
    assert.equal((await read()).reports[stage].independent,1)
    console.log('PASS camera stage',stage,guide)
    await page.click('#nextLesson')
  }
  assert.equal(s,home)
  assert((await read()).done)
  assert.deepEqual(Object.keys((await read()).reports),['1','3'])
  assert(!await page.evaluate(()=>mock.active))
  console.log('PASS one camera stream, solved on guide, physical rewind, independent 54/54 and camera release')
})
