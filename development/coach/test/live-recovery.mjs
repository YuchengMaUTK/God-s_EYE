// Render an interrupted practice stream. No model outputs, poses, reference
// algorithm or recovery triggers are injected into the application.
import {run,pause} from '../../test/edge.mjs'
import {enterFromSix} from './face-camera.mjs'
import {scrambled} from './motion.mjs'
import {list,play,turn} from '../cube.mjs'
import {key,unpack} from '../learner.mjs'
import assert from 'node:assert/strict'

await run('dist/GodsEye-Coach.html',async page=>{
  page.setDefaultTimeout(60000)
  await enterFromSix(page,scrambled)
  const entry=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).sessions[0],key)
  const seen=async()=>unpack((await entry()).seq)
  const show=async(state,yaw=.55,pitch=.48,ms=1300)=>{
    await page.evaluate(data=>{window.current=data}, {state,yaw,pitch,s:665})
    await pause(ms)
    console.log(await page.$eval('#trackStatus',b=>b.textContent),await seen())
  }
  await page.waitForFunction(()=>document.querySelector('#trackStatus').textContent==='跟踪中')
  for(const yaw of [.55,2.13,3.67])await show(scrambled,yaw,.48,700)
  assert.deepEqual(await seen(),[])
  const first=turn(scrambled,'R')
  await show(first)
  assert.deepEqual(await seen(),['R'])
  const next=play(first,list("F L U"))
  for(const [yaw,pitch] of [[.55,.48],[2.14,-.54],[3.7,.56],[-1.05,-.48]]){
    await show(next,yaw,pitch,1800)
    if(play(scrambled,await seen())===next)break
  }
  assert.equal(play(scrambled,await seen()),next)
  assert.deepEqual((await entry()).inferred,[[2,4]])
  await page.screenshot({path:'assets/coach/recovered.png'})
  const after=turn(next,"B'")
  await show(after)
  assert.equal(play(scrambled,await seen()),after)
  await page.click('#camOff')
  await page.click('#profileEntry')
  await page.click('#historyTab')
  await page.click('.session summary')
  assert.match(await page.$eval('.session',e=>e.textContent),/2–4.*等效/)
  console.log('PASS regrips, one turn, 3 missed turns, one more turn and history')
})
