// Supply a local recording as a live camera. The UI receives no initial state.
import {run} from '../../test/edge.mjs'
import {enterRecording} from './recorded-camera.mjs'
import {play,list,home} from '../cube.mjs'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const [video,label]=process.argv.slice(2)
await run('dist/GodsEye-Coach.html',async page=>{
  await enterRecording(page,video)
  await page.screenshot({path:'assets/coach/real-ui.png'})
  const out=await page.evaluate(()=>{
    const data=JSON.parse(localStorage.getItem('GodsEye.coach.preview.1'))
    return {entered:!!document.querySelector('[data-source=live]'),at:input.currentTime,state:data.sessions[0]?.start}
  })
  const target=play(home,list(JSON.parse(readFileSync(label)).scramble))
  console.log('Camera playback',out.entered,out.at,'matched',out.state&&[...target].filter((v,i)=>v===out.state[i]).length)
  assert.equal(out.entered,true);assert.equal(out.state,target)
  await page.click('#camOff')
})
