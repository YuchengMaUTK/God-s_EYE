// From development, after the coach build, run node coach/test/light-browser.mjs
// Use --full for the rest of the real recording. No camera permission or HTTP.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {build} from 'esbuild'
import {check,lock} from '../../tools/assets.mjs'
import {run} from '../../test/edge.mjs'
import {installCamera} from './fixture.mjs'
import {setVideo} from './harness.mjs'
import {motionExample,scrambled,outer} from './motion.mjs'
import {normalize} from './normalize.mjs'

// All three paths see the exact same bitmap. Only the worker's observation
// and optional scan preview are timed, excluding decoding and test transport.
const source=`
import {Observer} from './coach/vision/observer.mjs'
import {FaceBurst,classifyBatch,faceReference} from './coach/vision/face-burst.mjs'
import {assemble} from './coach/vision/face-order.mjs'
import {TurnTracker} from './coach/vision/turns.mjs'
const modes=['A','B','C'],runs=[]
let count=0
onmessage=async({data:{files,image,t,type,endFace,beginLive,synthetic}})=>{
  try{
    if(files){
      for(const mode of modes){
        const observer=new Observer(mode)
        await observer.start(files)
        runs.push({observer,shots:[],burst:new FaceBurst(),moves:[],stats:{face:[],read:[]}})
      }
      postMessage(true)
      return
    }
    if(!image){
      postMessage(runs.map(({stats,shots,error,initial,moves,tracker},i)=>({
        mode:modes[i],stats,faces:shots.map(s=>s.colors),error,initial,moves,end:tracker?.state
      })))
      return
    }
    // Balance the first/last position in a single worker. No concurrent readers.
    for(let k=0;k<3;k++){
      const row=runs[(count+k)%3],{observer,shots}=row
      if(beginLive){
        observer.reset(true)
        if(synthetic&&shots.length===6){
          classifyBatch(shots)
          const {solutions}=assemble(shots.map(s=>s.colors))
          if(solutions.length===1){
            row.initial=solutions[0]
            for(const shot of shots)shot.confirmed=true
            row.tracker=new TurnTracker(row.initial,{reference:faceReference(shots)})
          }else row.error='initial candidates '+solutions.length
        }
      }
      const start=performance.now()
      const f=await observer.observe(image,t,type)
      const observed=performance.now()
      if(type!=='read'){
        row.burst.add(f.face,t*1000)
        row.burst.preview(shots)
      }
      const elapsed=performance.now()-start
      row.stats[type==='read'?'read':'face'].push({
        ms:elapsed,observer:observed-start,post:f.timing[2],fit:!!f.r,
        ready:!!f.face&&!f.face.reason,source:!!observer.light?.sources?.length
      })
      if(endFace){
        const result=row.burst.finish(t*1000,shots)
        if(result.shot)shots.push(result.shot)
        else row.error??=result.error||'duplicate colour'
        row.burst=new FaceBurst()
      }
      if(type==='read'&&row.tracker)row.moves.push(...row.tracker.read(f).actions)
    }
    count++
    postMessage(true)
  }catch(e){postMessage({error:String(e.stack||e)})}
  finally{image?.close()}
}`

const {outputFiles}=await build({stdin:{contents:source,resolveDir:process.cwd()},bundle:true,
  write:false,format:'iife',target:'es2021'})
const worker=check('ort.js',readFileSync('assets/private/ort.js')).toString('utf8')+'\n'+outputFiles[0].text
const steps=outer.slice(0,6)
const motion=motionExample(steps,12,false)
const k=Math.PI/2
const faces=[[0,0,.28],[k,0,-k+.12],[-k,.1,-.34],[0,-k,2*k-.11],[Math.PI,0,2*k+.06],[0,k,k]]
  .map(([yaw,pitch,roll],i)=>({state:scrambled,yaw:yaw+.08,pitch:pitch-.04,roll,
    x:227+i*37,y:205+i*8,s:558+41*i,light:.87+.03*i}))
const live=[...Array(10).fill({state:scrambled,yaw:.55,pitch:.56,s:644}),...motion.views.slice(77)]
const full=process.argv.includes('--full')
const syntheticOnly=process.argv.includes('--synthetic')
function summarize(samples){
  const timed=samples.slice(5)
  const avg=key=>+(timed.reduce((sum,s)=>sum+s[key],0)/timed.length).toFixed(3)
  const sorted=timed.map(s=>s.ms).sort((a,b)=>a-b)
  return {frames:samples.length,timed:timed.length,pose:samples.filter(s=>s.fit).length,
    ready:samples.filter(s=>s.ready).length,lit:samples.filter(s=>s.source).length,
    observerMs:avg('observer'),postMs:avg('post'),meanMs:avg('ms'),
    p95Ms:+sorted[Math.ceil(sorted.length*.95)-1].toFixed(3)}
}
const clip='assets/coach/live-1117.mp4'
await run('dist/GodsEye-Coach.html',async page=>{
  await page.evaluate(installCamera)
  await setVideo(page,clip)
  const result=await page.evaluate(async({worker,faces,live,full,sha,syntheticOnly})=>{
    const {files}=JSON.parse(document.querySelector('#visionData').textContent)
    if(files['A.onnx'].sha256!==sha)throw Error('Unexpected sticker network')
    const url=URL.createObjectURL(new Blob([worker],{type:'text/javascript'}))
    const video=document.createElement('video')
    video.muted=true
    video.playsInline=true
    await new Promise((resolve,reject)=>{
      video.onloadeddata=resolve
      video.onerror=()=>reject(Error('Unable to open 11.17'))
      video.src=window.cameraFixtureURL
    })
    async function pass(synthetic){
      const w=new Worker(url)
      const call=data=>new Promise((resolve,reject)=>{
        w.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data)
        w.onerror=e=>reject(Error(e.message))
        w.postMessage(data,data.image?[data.image]:[])
      })
      try{
        await call({files})
        if(synthetic){
          for(const [j,view] of faces.entries())for(let i=0;i<10;i++){
            const t=(10*j+i)/14
            await call({image:await createImageBitmap(window.feed.draw(view)),t,type:'photo',endFace:i===9})
          }
          for(const [i,view] of live.entries()){
            await call({image:await createImageBitmap(window.feed.draw(view)),t:(60+i)/14,
              type:'read',synthetic,beginLive:i===0})
          }
        }else{
          for(const [start,end,hz] of [[0,5,14],[5,full?video.duration:10,24]]){
            for(let i=0;start+i/hz<Math.min(end,video.duration);i++){
              const t=start+i/hz
              await new Promise((resolve,reject)=>{
                video.onseeked=resolve
                video.onerror=()=>reject(Error('Seek failed at '+t))
                video.currentTime=t
              })
              await call({image:await createImageBitmap(video),t,
                type:t>=5?'read':t>=4?'photo':'face',beginLive:t===5})
            }
          }
        }
        return await call({})
      }finally{w.terminate()}
    }
    try{return syntheticOnly?{synthetic:await pass(true)}:{real:await pass(false),synthetic:await pass(true)}}
    finally{URL.revokeObjectURL(url);URL.revokeObjectURL(window.cameraFixtureURL)}
  },{worker,faces,live,full,syntheticOnly,sha:lock.files['A.onnx'].sha256})
  const report={}
  for(const [name,runs] of Object.entries(result)){
    console.log(name,'times in ms, first 5 samples per phase excluded, no decode, transport or turn search')
    report[name]=runs.flatMap(({mode,stats})=>Object.entries(stats)
      .map(([phase,rows])=>({phase,mode,...summarize(rows)})))
    console.table(report[name])
  }
  for(const {mode,error,faces,initial,moves,end} of result.synthetic){
    console.log(mode,'synthetic',faces,initial===scrambled,moves,end===motion.end,error||'')
  }
  for(const {mode,error,initial,moves,end} of result.synthetic){
    assert.equal(error,undefined,mode)
    assert.equal(initial,scrambled,mode)
    assert.deepEqual(normalize(moves),steps,mode)
    assert.equal(end,motion.end,mode)
  }
  assert.equal(result.synthetic[2].stats.read.filter(f=>f.source).length,0,'False light source on matte cube')
  report.motion=result.synthetic.map(({mode,faces,moves,end})=>({mode,faces,moves,correct:end===motion.end}))
  mkdirSync('assets/coach/light-abc',{recursive:true})
  writeFileSync('assets/coach/light-abc/browser'+(syntheticOnly?'-synthetic':'')+'.json',JSON.stringify(report,null,2))
})
