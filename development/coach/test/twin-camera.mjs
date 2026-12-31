import assert from 'node:assert/strict'
import {run,pause} from '../../test/edge.mjs'
import {loadSix,approveSix} from './face-camera.mjs'
import {scrambled} from './motion.mjs'
import {key} from '../learner.mjs'

await run('dist/GodsEye-Coach.html',async page=>{
  const shot=async name=>{
    await pause(320)
    await page.screenshot({path:'assets/coach/twin-'+name+'.png',fullPage:true})
  }
  const shift=async y=>page.evaluate(y=>{window.current={...window.current,y,s:540}},y)
  page.setDefaultTimeout(9000)
  await page.setViewport({width:1280,height:760})
  await loadSix(page,scrambled,{setup:true,cadence:30})
  await page.waitForSelector('#setupFrame[data-tone=ok]')
  await shot('ready')
  await shift(350)
  await page.waitForSelector('#setupFrame[data-tone=bad]')
  assert.match(await page.$eval('#setupNote',x=>x.textContent),/上移/)
  await shot('lower')
  await page.click('#cancelSetup')
  assert(await page.evaluate(()=>!mock.active))
  await page.click('#setupCam')
  await shift(231)
  await page.waitForSelector('#setupFrame[data-tone=ok]',{timeout:32000})
  await page.click('#startShots')
  await page.waitForSelector('#camVideo')
  await approveSix(page)
  await page.waitForFunction(()=>document.getElementById('trackStatus').textContent==='跟踪中')
  await shot('d0')
  await page.click('#d0Exit')
  await page.waitForSelector('body.in-cross')
  await shot('desk')
  const check=async()=>{
    const sizes=await page.evaluate(()=>{
      const rect=k=>document.querySelector(k).getBoundingClientRect()
      const cube=rect('#cube canvas'),cam=rect('#live'),dock=rect('#cameraDock'),scene=rect('#scene')
      const touch=(a,b)=>a.bottom>b.top&&a.top<b.bottom&&a.left<b.right&&a.right>b.left
      return {cube:[cube.width,cube.height],cam:[cam.width,cam.height],
        overlap:touch(cube,dock),overflow:document.body.scrollWidth>innerWidth+1||dock.bottom>scene.bottom+1,
        clip:Math.abs(cam.width/cam.height-document.getElementById('live').videoWidth/document.getElementById('live').videoHeight)}
    })
    console.log(sizes)
    assert(sizes.cube.every((v,i)=>v>sizes.cam[i]*1.45))
    assert(!sizes.overlap&&!sizes.overflow&&sizes.clip<.01)
  }
  await check()
  await shift(350)
  await page.waitForSelector('#cameraDock[data-side=bottom]')
  assert.match(await page.$eval('#frameNote',el=>el.textContent),/上移/)
  assert.equal(await page.$eval('#frameBox',el=>getComputedStyle(el).borderTopColor),'rgb(255, 177, 66)')
  await shot('edge')
  await page.click('#lensToggle')
  await page.waitForSelector('#cameraDock.expanded')
  await shot('wide')
  await page.keyboard.press('Escape')
  await shift(240)
  await page.waitForSelector('#cameraDock:not(.expanded)[data-side=""] #frameBox:not([hidden])')
  assert(await page.evaluate(()=>mock.active&&document.getElementById('live').srcObject===mock&&calls.length===2))
  assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).sessions[0].seq,key),'')
  await page.evaluate(()=>window.coverFrame=true)
  await page.waitForFunction(()=>document.getElementById('gripNames').textContent==='朝向暂留')
  await page.click('#followMode')
  await page.click('#alignEyes')
  assert(await page.$eval('#alignEyes',b=>b.disabled))
  await page.evaluate(()=>window.coverFrame=false)
  await page.waitForSelector('#followChoices[hidden]',{timeout:3500})
  await page.waitForSelector('#gripNames[data-grip=UF]')
  await page.waitForSelector('#toast[hidden]')
  await page.click('#seeTarget')
  await shot('target')
  await page.click('#followBack')
  for(const [width,height] of [[1440,900],[1024,660],[820,980],[390,844],[320,665]]){
    await page.setViewport({width,height})
    await shot(width)
    await check()
  }
  await page.click('#crossExit')
  await shot('phone')
  await page.setViewport({width:1280,height:760})
  await shot('practice')
  await page.click('#camOff')
  assert(await page.evaluate(()=>!mock.active))
  await shot('manual')
  console.log('PASS preview, edges, single-stream scan and handoff, twin, zoom and small screens')
})
