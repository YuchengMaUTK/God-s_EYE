// The page only receives a MediaStream, as it would from a webcam.
import {run,pause} from '../../test/edge.mjs'
import assert from 'node:assert/strict'
import {enterFromSix} from './face-camera.mjs'
import {scrambled} from './motion.mjs'
import {home,list,play,turn} from '../cube.mjs'
import {normalize} from './normalize.mjs'
const small=process.argv.includes('--mobile'),solve=process.argv.includes('--finish')
const start=solve?play(home,list("F2 U' R'")):scrambled
const actions=list(solve?'R U F2':"L' U2 R B2 D F' B")
const html='dist/GodsEye-Coach'+(small?'-standalone':'')+'.html'
await run(html,async page=>{
  if(small)await page.setViewport({width:390,height:844,deviceScaleFactor:1})
  page.setDefaultTimeout(18000)
  await enterFromSix(page,start)
  const log=()=>page.evaluate(()=>{
    const session=JSON.parse(localStorage.getItem('GodsEye.coach.preview.1')).sessions[0]
    return {session,steps:Array.from(document.querySelectorAll('#moves .token'),e=>e.textContent.replace('′',"'"))}
  })
  assert.equal((await log()).session.start,start)
  await page.keyboard.press('R')
  await page.evaluate(s=>{window.current={state:s}},start)
  await page.waitForFunction(()=>document.getElementById('trackStatus').textContent==='跟踪中')
  await pause(450)
  assert.deepEqual((await log()).steps,[])
  const trial=[]
  let s=start
  for(const [i,move] of actions.entries()){
    const next=turn(s,move)
    await page.evaluate(async({s,move,next})=>{
      for(const amount of [.25,.5,.75]){
        window.current={state:s,move,amount}
        await new Promise(r=>setTimeout(r,85))
      }
      window.current={state:next}
    },{s,move,next})
    trial.push(move)
    await page.waitForFunction(n=>document.querySelectorAll('#moves .token').length>=n,{timeout:3600},trial.length)
    await pause(310)
    const entry=await log()
    console.log('action',move,entry.steps.join(' '))
    assert.deepEqual(normalize(entry.steps),normalize(trial))
    assert.equal(play(start,entry.steps),next)
    assert.equal(entry.session.seq.length,entry.steps.length)
    if(i===1)await page.screenshot({path:'assets/live-ui'+(small?'-mobile':'')+'.png',fullPage:true})
    s=next
  }
  assert.equal(await page.evaluate(()=>opened),1)
  if(solve){
    await page.waitForSelector('dialog.summary[open]')
    assert.equal((await log()).session.done,true)
  }else{
    assert(await page.evaluate(()=>mock.active))
    await page.click('#camOff')
    await page.waitForSelector('[data-source=manual]')
    const result=await log()
    assert.equal(play(start,result.steps),s)
  }
  assert.equal(await page.evaluate(()=>mock.active),false)
  if(solve)await page.click('#quit')
  await page.click('#profileEntry')
  await page.click('#historyTab')
  await page.click('.session summary')
  const stored=await page.$eval('.session .mono',el=>el.textContent.replaceAll('′',"'"))
  assert.deepEqual(normalize(stored.split(' ')),normalize(actions))
  assert.equal(await page.$$eval('.session',a=>a.length),1)
  assert.equal(!!await page.$('#resume'),!solve)
  console.log('PASS camera to move log, no keyboard interference or double entry, release camera')
})
