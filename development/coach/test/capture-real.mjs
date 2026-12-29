// Supply a local recording as a live camera. The UI receives no initial state.
import {run} from '../../test/edge.mjs'
import {setVideo} from './harness.mjs'
import {play,list,home} from '../cube.mjs'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const [video,label]=process.argv.slice(2)
await run('dist/GodsEye-Coach.html',async page=>{
  await setVideo(page,video)
  await page.evaluate(()=>{
    window.input=document.createElement('video')
    input.src=window.cameraFixtureURL;input.muted=true;input.playsInline=true
    navigator.mediaDevices.getUserMedia=async()=>{
      input.playbackRate=.62
      await input.play()
      return input.captureStream()
    }
  })
  if(!await page.$('#begin360'))await page.click('.tools [data-action=scan]')
  await page.click('#begin360')
  await page.waitForFunction(()=>document.querySelector('[data-source=live]')||parseInt(document.querySelector('#autoCount')?.textContent)>15)
  await page.screenshot({path:'assets/real-ui.png'})
  await page.waitForFunction(()=>document.querySelector('[data-source=live]')||input.ended,{timeout:29000})
  const out=await page.evaluate(()=>{
    const data=JSON.parse(localStorage.getItem('GodsEye.coach.preview.1'))
    return {entered:!!document.querySelector('[data-source=live]'),at:input.currentTime,state:data.sessions[0]?.start,
      seen:document.querySelector('#autoCount')?.textContent}
  })
  const target=play(home,list(JSON.parse(readFileSync(label)).scramble))
  console.log('Camera playback',out.entered,out.at,'matched',out.state&&[...target].filter((v,i)=>v===out.state[i]).length,out.seen||'')
  assert.equal(out.entered,true);assert.equal(out.state,target)
  await page.click('#camOff')
})
