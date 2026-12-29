// Provide a real clip and an external reference. No labels are injected into the page.
import {run} from '../../test/edge.mjs'
import {setVideo} from './harness.mjs'
import {play,list,home} from '../cube.mjs'
import {normalize} from './normalize.mjs'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const [video,label,rate='1']=process.argv.slice(2)
await run('dist/GodsEye-Coach.html',async page=>{
  await setVideo(page,video)
  await page.evaluate(speed=>{
    const input=window.input=document.createElement('video')
    input.src=window.cameraFixtureURL;input.muted=true;input.playsInline=true
    window.seen=[]
    navigator.mediaDevices.getUserMedia=async()=>{
      input.playbackRate=speed
      await input.play()
      const stream=input.captureStream()
      new MutationObserver(()=>{
        const n=document.querySelectorAll('#moves .token').length
        if(n!==seen.at(-1)?.n)seen.push({n,t:input.currentTime})
      }).observe(document.getElementById('moves'),{childList:true})
      return stream
    }
  },Number(rate))
  if(!await page.$('#begin360'))await page.click('.tools [data-action=scan]')
  await page.click('#begin360')
  await page.waitForFunction(()=>document.querySelector('[data-source=live]')||input.ended,{timeout:110000})
  const at=await page.evaluate(()=>input.currentTime)
  await page.waitForFunction(()=>input.ended||document.querySelectorAll('#moves .token').length>=2,{timeout:120000})
  await page.screenshot({path:'assets/coach/live-recording.png'})
  await page.waitForFunction(()=>input.ended,{timeout:160000})
  const result=await page.evaluate(()=>({
    start:JSON.parse(localStorage.getItem('GodsEye.coach.preview.1')).sessions[0]?.start,
    turns:Array.from(document.querySelectorAll('#moves .token'),e=>e.textContent.replace('′',"'")),
    seen,at:input.duration,complete:!document.getElementById('autoVideo')
  }))
  const ref=JSON.parse(readFileSync(label))
  const start=play(home,list(ref.scramble))
  const exp=normalize(ref.event_frames.filter(e=>e[1]<result.at).map(e=>e[2]))
  const observed=normalize(result.turns)
  console.log({scan:at,seconds:result.at,at:result.seen.map(e=>e.t.toFixed(2)),initial:result.start===start,observed,exp})
  assert(result.complete);assert.equal(result.start,start)
  assert.deepEqual(observed,exp)
  assert.equal(play(start,observed),play(start,exp))
})
