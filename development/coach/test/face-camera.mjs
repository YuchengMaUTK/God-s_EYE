import {installCamera} from './fixture.mjs'
import assert from 'node:assert/strict'
import {key} from '../learner.mjs'

// The test driver behaves like a user holding each face until the green tick.
// No state or camera angles are sent to the app or its worker.
export async function loadSix(page,state,{stuck=false,cadence=0,setup=false}={}){
  await page.evaluate(installCamera)
  await page.evaluate(({state,stuck,cadence})=>{
    window.calls=[];window.opened=0
    const k=Math.PI/2
    const views=[[0,0,.28],[k,0,-k+.12],[-k,.1,-.34],[0,-k,2*k-.11],[Math.PI,0,2*k+.06],[0,k,k]]
    window.initialFaces=views.map(([yaw,pitch,roll],i)=>({
      state,yaw:yaw+.08,pitch:pitch-.04,roll,x:227+i*37,y:205+i*8,s:558+41*i,light:.87+.03*i}))
    window.current={state}
    window.holdFace=stuck?0:null
    navigator.mediaDevices.getUserMedia=async constraints=>{
      calls.push(constraints);opened++
      // Preserve the live stream clock, without rendering the same cube at
      // every tick while the user holds it still.
      const cache=document.createElement('canvas')
      cache.width=feed.raw.width;cache.height=feed.raw.height
      const backup=cache.getContext('2d'),out=feed.raw.getContext('2d')
      let last=''
      const draw=()=>{
        const body=document.getElementById('scanBody')
        const taking=body?.dataset.step==='capture'
        const n=window.holdFace??Number(body?.dataset.slot)
        if(window.afterCapture&&(!body||body.dataset.step==='enter'))return window.afterCapture()
        if(window.skipDrawing||body&&['captured','review','checking','correction'].includes(body.dataset.step))return
        const data=taking?initialFaces[n]:window.current
        const id=taking||cadence?JSON.stringify(data):''
        if(!id||id!==last){
          backup.drawImage(feed.draw(data),0,0)
          last=id
        }else out.drawImage(cache,0,0)
        if(window.coverFrame){
          out.fillStyle='#686765';out.fillRect(0,0,640,480)
        }
      }
      draw()
      const stream=window.mock=feed.raw.captureStream(cadence||25)
      const tick=setInterval(()=>{if(!stream.active){clearInterval(tick);return}draw()},cadence?1000/cadence:73)
      return stream
    }
    window.scanEvents=[]
    window.acceptedTimes=[]
    const listen=new MutationObserver(()=>{
      const count=document.querySelectorAll('#captureStrip .done').length
      if(count>window.acceptedTimes.length)window.acceptedTimes.push(Math.round(performance.now()))
      const node=document.querySelector('#shotVerdict')
      const label=node?.textContent
      if(label&&label!==window.scanEvents.at(-1)?.label){
        window.scanEvents.push({at:Math.round(performance.now()),label,note:document.getElementById('shotNote').textContent})
      }
    })
    listen.observe(document.body,{childList:true,subtree:true})
  },{state,stuck,cadence})
  if(!await page.$('#enableCam'))await page.click('.tools [data-action=scan]')
  await page.click(setup?'#setupCam':'#enableCam')
  await page.waitForSelector(setup?'#setupVideo':'#camVideo',{timeout:32000})
}

export async function awaitReview(page){
  try{
    await page.waitForSelector('#approveFace',{timeout:120000})
  }catch(e){
    console.log('scan',await page.evaluate(()=>scanEvents.slice(-10)));throw e
  }
  assert.equal(await page.$$eval('#reviewStrip button',a=>a.length),6)
  assert.equal(await page.$('#legality'),null)
}
export async function approveSix(page){
  await awaitReview(page)
  for(let i=0;i<6;i++){
    assert.equal(await page.$eval('#scanBody',b=>+b.dataset.slot),i)
    assert.equal(await page.$eval('#approveFace',b=>b.disabled),false)
    await page.click('#approveFace')
  }
}
export async function checkEntered(page,state){
  await page.waitForSelector('[data-source=live] #trackPanel',{visible:true,timeout:11000})
  await page.click('#d0Exit')
  const start=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).sessions[0].start,key)
  assert.equal(start,state)
  assert(await page.evaluate(()=>window.mock.active&&calls.length===1&&calls[0].audio===false))
}
export async function enterFromSix(page,state){
  await loadSix(page,state)
  await approveSix(page)
  await checkEntered(page,state)
  // These callers test unguided tracking and chat. The lesson itself has
  // a separate camera run that stays in the course after D0.
  if(await page.$('body.in-cross'))await page.click('#crossExit')
}
