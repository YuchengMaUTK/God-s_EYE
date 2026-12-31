// Simulate a wrong centre reading without touching the camera image, the
// eight surrounding stickers or cube solver.
import {run} from '../../test/edge.mjs'
import {loadSix,awaitReview,checkEntered} from './face-camera.mjs'
import {home,play,list,names} from '../cube.mjs'
import assert from 'node:assert/strict'

const state=play(home,list("L2 U B D' R U2 F B L' U F' D2 B R2"))
const last=process.argv.includes('--last')
await run('dist/GodsEye-Coach.html',async page=>{
  page.setDefaultTimeout(75000)
  assert.deepEqual(await page.evaluate(()=>{
    const {files}=JSON.parse(document.getElementById('visionData').textContent)
    return Object.keys(files).filter(f=>f.endsWith('.onnx'))
  }),['A.onnx'])
  if(!last)await page.setViewport({width:390,height:844,deviceScaleFactor:1})
  await page.evaluate(last=>{
    window.forcedOrange=0
    const RealWorker=window.Worker
    window.Worker=class extends RealWorker{
      constructor(...args){
        super(...args)
        this.addEventListener('message',e=>{
          const centre=e.data.value?.face?.cells?.[4]
          const step=document.getElementById('scanBody')
          if(centre&&step?.dataset.step==='capture'&&+step.dataset.slot===(last?5:0)){
            window.forcedOrange++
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
  // Both photos should survive until review without asking the user to
  // choose a centre at capture time, even when the collision happens last.
  await page.waitForFunction(()=>document.querySelector('#approveFace,#pairView .pairPick'))
  assert.equal(await page.$('#pairView .pairPick'),null)
  await awaitReview(page)
  assert(await page.evaluate(()=>window.forcedOrange>0))
  assert.equal(await page.evaluate(()=>window.acceptedTimes.length),6)
  const order=last?'LFDBUR':'RLFDBU'
  const before=[],centres=[],pixels={}
  for(let i=0;i<6;i++){
    assert.equal(await page.$eval('#scanBody',e=>+e.dataset.slot),i)
    const f=order[i]
    const label=await page.$eval('[data-square="4"]',e=>e.textContent)
    before.push(label)
    if(f==='R'||f==='L'){
      assert.equal(label,'？')
      assert.equal(await page.$eval('#approveFace',b=>b.disabled),true)
      pixels[f]=await page.$eval('#facePhoto',c=>[...c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data])
      await page.click('[data-square="4"]')
      await page.click('#facePalette [data-paint='+f+']')
    }
    centres.push(await page.$eval('[data-square="4"]',e=>e.textContent))
    assert.equal(centres[i],names[f])
    assert.equal(await page.$('#colourMethod'),null)
    assert.equal(await page.$eval('#approveFace',b=>b.disabled),false)
    await page.click('#approveFace')
  }
  assert.equal(before.join(''),last?'？绿黄蓝白？':'？？绿黄蓝白')
  assert(pixels.R[1]+35<pixels.L[1],'Both original photos must remain distinct and in order')
  await checkEntered(page,state)
  console.log('PASS forced orange collision, six photos retained, manual review, 54/54',before.join(''),centres.join(''))
})
