// Provide a real clip and an external reference. No labels are injected into the page.
import {run} from '../../test/edge.mjs'
import {enterRecording} from './recorded-camera.mjs'
import {play,list,home} from '../cube.mjs'
import {normalize} from './normalize.mjs'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const [video,label,rate='1']=process.argv.slice(2)
await run('dist/GodsEye-Coach.html',async page=>{
  const at=await enterRecording(page,video,Number(rate))
  await page.waitForFunction(()=>input.ended||document.querySelectorAll('#moves .token').length>=2,{timeout:120000})
  await page.screenshot({path:'assets/coach/live-recording.png'})
  await page.waitForFunction(()=>input.ended,{timeout:160000})
  const result=await page.evaluate(()=>({
    start:JSON.parse(localStorage.getItem('GodsEye.coach.preview.1')).sessions[0]?.start,
    turns:Array.from(document.querySelectorAll('#moves .token'),e=>e.textContent.replace('′',"'")),
    seen,at:input.duration,complete:!document.getElementById('camVideo')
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
