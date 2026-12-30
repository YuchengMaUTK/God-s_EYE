// Exercise the actual camera worker, then compare the three methods on
// each captured image. This test uses a deterministic artificial webcam.
import {run} from '../../test/edge.mjs'
import {loadSix,checkEntered} from './face-camera.mjs'
import {home,list,play} from '../cube.mjs'
import assert from 'node:assert/strict'

const state=play(home,list("L2 U B D' R U2 F B L' U F' D2 B R2"))
await run('dist/GodsEye-Coach-legacy.html',async page=>{
  page.setDefaultTimeout(18000)
  await loadSix(page,state)
  // A static webcam image doesn't need a fresh 3D software render at 14 Hz.
  // Keep the MediaStream clock and emit the same camera pixels while held.
  await page.evaluate(()=>{
    const render=feed.draw,canvas=document.createElement('canvas')
    canvas.width=feed.raw.width;canvas.height=feed.raw.height
    const saved=canvas.getContext('2d'),ctx=feed.raw.getContext('2d')
    let last=null
    feed.draw=data=>{
      if(data!==last){saved.drawImage(render(data),0,0);last=data}
      else ctx.drawImage(canvas,0,0)
      return feed.raw
    }
  })
  try{await page.waitForSelector('#colourMethod',{timeout:155000})}
  catch(err){console.log(await page.evaluate(()=>scanEvents.slice(-8)));throw err}
  const text=()=>page.$$eval('#faceColors button',buttons=>buttons.map(e=>e.textContent).join(''))
  for(let i=0;i<6;i++){
    assert.equal(await page.$eval('#colourMethod',e=>e.value),'native')
    const a=await text()
    await page.select('#colourMethod','stretch')
    const b=await text()
    await page.select('#colourMethod','coach')
    const c=await text()
    console.log(i,a,b,c)
    if(!i){
      await page.select('#colourMethod','native')
      await page.setViewport({width:390,height:844})
      assert(await page.$eval('#dialog',d=>d.scrollWidth<=d.clientWidth+1))
      await page.setViewport({width:1420,height:930})
      await page.click('[data-square="4"]')
      await page.click('#facePalette [data-paint=R]')
      await page.select('#colourMethod','coach')
      assert.equal((await text())[4],'红')
      await page.click('[data-square="4"]')
      await page.click('#facePalette [data-paint=F]')
      assert.equal(await text(),c)
    }else if(a===c)await page.select('#colourMethod','native')
    assert.equal(await page.$eval('#approveFace',b=>b.disabled),false)
    await page.click('#approveFace')
  }
  await checkEntered(page,state)
  console.log('Six photos and confirmed cube OK')
})
