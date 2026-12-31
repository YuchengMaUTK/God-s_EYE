// Drive the same interface with a recording made at the five-second cadence.
// This helper never receives the scramble, move record or expected colours.
import {setVideo} from './harness.mjs'
import {approveSix} from './face-camera.mjs'

export async function enterRecording(page,file,speed=1){
  await setVideo(page,file)
  await page.evaluate(async()=>{
    const v=window.input=document.createElement('video')
    v.muted=true;v.playsInline=true
    await new Promise((resolve,reject)=>{
      v.onloadeddata=resolve;v.onerror=()=>reject(Error('录像无法解码'))
      v.src=window.cameraFixtureURL
    })
    // An MP4 from MediaRecorder may start with a non-zero first PTS. Until
    // that first frame is actually decoded, drawImage can silently do nothing.
    await new Promise((resolve,reject)=>{
      v.onseeked=resolve;v.onerror=()=>reject(Error('录像首帧无法读取'))
      v.currentTime=.10
    })
    const canvas=document.createElement('canvas')
    canvas.width=v.videoWidth;canvas.height=v.videoHeight
    const ctx=canvas.getContext('2d',{alpha:false})
    window.seen=[];window.scanEvents=[]
    navigator.mediaDevices.getUserMedia=async()=>{
      const stream=canvas.captureStream(25)
      const draw=()=>ctx.drawImage(v,0,0)
      draw()
      const id=setInterval(()=>{if(stream.active)draw();else clearInterval(id)},50)
      // The first image primes the camera. Start playback on the first 5.
      let running=false
      const observer=new MutationObserver(()=>{
        const stage=document.getElementById('scanBody')?.dataset.step
        if(!running&&stage==='capture'&&document.querySelector('#pauseShot:enabled')&&
           document.getElementById('shotCountdown')?.textContent==='5'){
          running=true;v.play()
        }
        const label=document.getElementById('shotVerdict')?.textContent
        if(label&&label!==scanEvents.at(-1)?.label)scanEvents.push({label,t:v.currentTime})
        if(stage==='captured'){v.pause();observer.disconnect()}
      })
      observer.observe(document.body,{childList:true,subtree:true})
      new MutationObserver(()=>{
        const n=document.querySelectorAll('#moves .token').length
        if(n!==seen.at(-1)?.n)seen.push({n,t:v.currentTime})
      }).observe(document.getElementById('moves'),{childList:true})
      return stream
    }
  })
  if(!await page.$('#enableCam'))await page.click('.tools [data-action=scan]')
  await page.click('#enableCam')
  await page.waitForFunction(()=>document.querySelector('#approveFace')||input.ended,{timeout:69000})
  if(await page.evaluate(()=>input.ended&&!document.querySelector('#approveFace'))){
    await new Promise(r=>setTimeout(r,4200))
    if(!await page.$('#approveFace')){
      console.log('Capture timeline',await page.evaluate(()=>scanEvents))
      throw Error('录像结束，六面尚未拍齐。请用每 5 秒换面的录像。')
    }
  }
  await approveSix(page)
  await page.waitForFunction(()=>document.querySelector('[data-source=live] #trackPanel,.fixFaces,#angleCam'))
  if(await page.$('.fixFaces'))throw Error('请核对拍摄结果，自动测试不会修改颜色。')
  // If needed, the next clear two-face view resolves a non-unique state.
  const at=await page.evaluate(async speed=>{
    const at=input.currentTime
    if(!input.ended){input.playbackRate=speed;await input.play()}
    return at
  },speed)
  await page.waitForSelector('[data-source=live] #trackPanel',{visible:true,timeout:16000})
  await page.click('#d0Exit')
  if(await page.$('body.in-cross'))await page.click('#crossExit')
  return at
}
