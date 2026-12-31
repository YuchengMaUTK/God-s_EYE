// Run from development on one logical CPU: node coach/test/live-rate.mjs
// A real <video> and the same offline recognition worker for both schedulers.
// No physical camera, live calibration, 3D display or network is involved.
import assert from 'node:assert/strict'
import {run} from '../../test/edge.mjs'
import {openObserver} from './harness.mjs'
import {scrambled} from './motion.mjs'

await run('dist/GodsEye-Coach.html',async page=>{
  await openObserver(page)
  const results=await page.evaluate(async state=>{
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,Math.max(0,ms)))
    const frames=[]
    // Keep the rendering work and video sampling cadence independent. The clip
    // loops a small whole-cube wobble; each cycle starts from the same picture.
    for(let j=0;j<30;j++){
      const a=2*Math.PI*j/30
      frames.push(await createImageBitmap(feed.draw({state,s:660,yaw:.55+.10*Math.sin(a),
        pitch:.45+.05*Math.cos(a),roll:.06*Math.sin(a)})))
    }
    const video=document.createElement('video')
    video.muted=true
    video.playsInline=true
    video.style='position:fixed;top:0;left:0;width:320px;height:240px;z-index:999'
    document.body.append(video)
    const track=new MediaStreamTrackGenerator({kind:'video'})
    const writer=track.writable.getWriter()
    video.srcObject=new MediaStream([track])
    let running=true,arrival,arrivalId,serial=0
    const produce=(async()=>{
      const start=performance.now()
      while(running){
        const at=start+serial*1000/30
        await sleep(at-performance.now())
        if(!running)break
        const frame=new VideoFrame(frames[serial%30],{timestamp:Math.round(at*1000),duration:33333})
        try{await writer.write(frame)}finally{frame.close()}
        serial++
      }
    })()
    function see(now,meta){
      arrival?.push(meta.mediaTime)
      arrivalId=video.requestVideoFrameCallback(see)
    }
    async function trial(label){
      await obs.reset()
      const samples=[]
      let failed
      // 24 Hz still takes exactly the original d04af5f scan code path.
      const stop=helper.watch(video,obs,f=>samples.push({t:f.t,fit:!!f.r,
        ms:f.timing.reduce((a,b)=>a+b,0)}),e=>{failed=e},label==='old'?24:60)
      await sleep(1050)
      const n=samples.length,base=serial,start=performance.now()
      arrival=[]
      await sleep(5000)
      const elapsed=(performance.now()-start)/1000
      stop()
      if(failed)throw failed
      const arrived=arrival
      arrival=null
      const rows=samples.slice(n)
      const ms=rows.map(r=>r.ms).sort((a,b)=>a-b)
      const result={label,elapsed,sent:serial-base,presented:arrived.length,completed:rows.length,
        fits:rows.filter(r=>r.fit).length,workerTotal:ms.reduce((a,b)=>a+b,0),
        workerP95:ms[Math.floor(ms.length*.95)],frameHz:(arrived.length-1)/(arrived.at(-1)-arrived[0]),
        ordered:rows.every((r,i)=>!i||r.t>rows[i-1].t)}
      await sleep(100)
      return result
    }
    try{
      await video.play()
      arrivalId=video.requestVideoFrameCallback(see)
      const results=[]
      for(const name of ['old','new','new','old'])results.push(await trial(name))
      return results
    }finally{
      running=false
      video.cancelVideoFrameCallback(arrivalId)
      await produce
      await writer.close()
      track.stop()
      video.srcObject=null
      video.remove()
      for(const f of frames)f.close()
      obs.close()
    }
  },scrambled)
  console.table(results)
  const rate={}
  for(const label of ['old','new']){
    const sum=k=>results.filter(r=>r.label===label).reduce((a,b)=>a+b[k],0)
    const seconds=sum('elapsed'),completed=sum('completed')
    const round=v=>Number(v.toFixed(2))
    rate[label]=completed/seconds
    console.log(label,{seconds:round(seconds),presentedHz:round(sum('presented')/seconds),
      completed,completedHz:round(rate[label]),withPose:sum('fits'),meanWorkerMs:round(sum('workerTotal')/completed)})
  }
  console.log('Recognition throughput ratio',Number((rate.new/rate.old).toFixed(3)))
  assert(results.every(r=>r.ordered&&r.completed>0&&r.fits>0))
  assert(results.every(r=>r.sent/r.elapsed>29&&r.sent/r.elapsed<31),'Input clock was not 30 Hz')
})
