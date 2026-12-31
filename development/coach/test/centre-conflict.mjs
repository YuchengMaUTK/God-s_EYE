// Simulate a wrong centre reading without touching the camera image, the
// eight surrounding stickers, subsequent legacy readings or cube solver.
import {run,pause} from '../../test/edge.mjs'
import {loadSix,awaitReview,checkEntered} from './face-camera.mjs'
import {home,play,list} from '../cube.mjs'
import assert from 'node:assert/strict'

const state=play(home,list("L2 U B D' R U2 F B L' U F' D2 B R2"))
const last=process.argv.includes('--last')
await run('dist/GodsEye-Coach.html',async page=>{
  page.setDefaultTimeout(75000)
  if(!last)await page.setViewport({width:390,height:844,deviceScaleFactor:1})
  await page.evaluate(last=>{
    const RealWorker=window.Worker
    window.Worker=class extends RealWorker{
      constructor(...args){
        super(...args)
        this.addEventListener('message',e=>{
          const centre=e.data.value?.face?.cells?.[4]
          const step=document.getElementById('scanBody')
          if(centre&&step?.dataset.step==='capture'&&+step.dataset.slot===(last?5:0)){
            centre.p=[0,0,0,0,1,0]
            centre.rgb=[241,122,12]
          }
        })
      }
    }
  },last)
  await loadSix(page,state)
  await page.evaluate(last=>{
    const order=last?[2,0,3,4,5,1]:[1,2,0,3,4,5]
    window.initialFaces=order.map(i=>initialFaces[i])
  },last)
  await page.waitForSelector('#captureStrip [data-centre=L].done')
  await page.waitForSelector('#pairView .pairPick',{visible:true})
  assert.match(await page.$eval('#pairView h2',el=>el.textContent),/哪张.*红色/)
  assert.equal(await page.$$eval('#pairView canvas',a=>a.length),2)
  assert(await page.$eval('#dialog',el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1))
  const selector=last?'[data-side=current]':'[data-side=prior]'
  const pixels=await page.$$eval('#pairView canvas',cs=>cs.map(c=>[...c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data]))
  assert(pixels[+last][1]+35<pixels[1-Number(last)][1])
  await page.screenshot({path:'assets/coach/centre-conflict-'+(last?'last':'phone')+'.png'})
  // Hold longer than a camera cache lifetime and an entire countdown.
  await pause(5300)
  assert.equal(await page.$eval('#scanBody',e=>e.dataset.step),'compare')
  assert.equal(await page.$$eval('#captureStrip .done',a=>a.length),last?5:1)
  await page.click(selector+' .pairPick')
  await page.waitForSelector('#captureStrip [data-centre=R].done')
  assert.equal(await page.$$eval('#captureStrip .done',a=>a.length),last?6:2)
  await awaitReview(page)
  const centres=[]
  for(let i=0;i<6;i++){
    const read=()=>page.$eval('[data-square="4"]',e=>e.textContent)
    const c=await read()
    centres.push(c)
    assert(await page.$('#colourMethod'))
    for(const mode of ['coach','stretch','native']){
      await page.select('#colourMethod',mode)
      assert.equal(await read(),c)
    }
    assert.equal(await page.$eval('#approveFace',b=>b.disabled),false)
    await page.click('#approveFace')
  }
  assert.equal(centres.join(''),last?'橙绿黄蓝白红':'红橙绿黄蓝白')
  await checkEntered(page,state)
  console.log('PASS forced orange collision, preserved photos, stable centres across methods, 54/54',centres)
})
