// Run from development. Only the first event time is used to bound the
// inspection interval. The camera worker receives pixels and timestamps only.
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {run} from '../../test/edge.mjs'
import {openObserver,recording} from './harness.mjs'

const folder=resolve('../../../plans/GodsEye867_real_20261213')
const out='assets/coach/relative/raw'
const load=path=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''))
const ids=process.argv.slice(2)
const clips=[]
for(const [clip,{file}] of Object.entries(load(join(folder,'local57/input.json')))){
  if(ids.length&&!ids.includes(clip))continue
  const report=join(folder,'reports/live_mixed',clip+'.json')
  const path=join(folder,'local57/clips',file)
  if(!existsSync(report)||!existsSync(path))continue
  const until=Math.min(12,Number(load(report).event_frames?.[0]?.[1])-.25)
  if(until>0)clips.push({clip,path,until})
}
clips.sort((a,b)=>b.until-a.until)
mkdirSync(out,{recursive:true})
const hz=10

// Browser builds can lack HEVC. Decode sequentially in RAM with a single
// CPU thread and send lossless frames at the tracker's 1024px working size.
const decoder=String.raw`
import sys,cv2 as cv,base64
cv.setNumThreads(1)
cv.ocl.setUseOpenCL(False)
cap=cv.VideoCapture(sys.argv[1],cv.CAP_FFMPEG,[cv.CAP_PROP_N_THREADS,1])
assert cap.isOpened()
fps=cap.get(cv.CAP_PROP_FPS)
assert fps>0
i=j=0
while i/10 < float(sys.argv[2]) and cap.grab():
    if j==round(i*fps/10):
        ok,img=cap.retrieve()
        assert ok
        h,w=img.shape[:2]
        k=min(1,1024/max(h,w))
        if k<1: img=cv.resize(img,(round(w*k),round(h*k)),interpolation=cv.INTER_AREA)
        ok,raw=cv.imencode('.png',img,[cv.IMWRITE_PNG_COMPRESSION,1])
        assert ok
        print(base64.b64encode(raw).decode(),flush=True)
        i+=1
    j+=1
cap.release()
`
async function decode(page,path,until){
  const child=spawn(process.env.COACH_PYTHON||'python',['-B','-c',decoder,path,String(until)],{
    windowsHide:true,stdio:['ignore','pipe','inherit'],
    env:{...process.env,OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1',OMP_NUM_THREADS:'1'}
  })
  const done=new Promise((ok,fail)=>{child.on('exit',ok);child.on('error',fail)})
  const frames=[]
  try{
    for await(const line of createInterface({input:child.stdout})){
      frames.push(await page.evaluate(async (s,t)=>{
        const raw=Uint8Array.fromBase64?Uint8Array.fromBase64(s):Uint8Array.from(atob(s),c=>c.charCodeAt(0))
        const image=await createImageBitmap(new Blob([raw],{type:'image/png'}))
        try{return await obs.read(image,t)}finally{image.close()}
      },line,frames.length/hz))
    }
    if((await done)!==0)throw Error('Local decoder stopped')
  }finally{if(child.exitCode==null)child.kill()}
  return frames
}

await run('dist/GodsEye-Coach.html',async page=>{
  const input=await page.evaluateHandle(()=>document.createElement('input'))
  await input.evaluate(e=>e.type='file')
  const errors=[]
  for(const {clip,path,until} of clips){
    const dest=join(out,clip+'.json')
    if(existsSync(dest)&&load(dest).frames?.length===Math.ceil(until*hz))continue
    const before=performance.now()
    try{
      await openObserver(page)
      await input.uploadFile(path)
      const supported=await input.evaluate(async e=>{
        const v=document.createElement('video')
        window.cameraFixtureURL=URL.createObjectURL(e.files[0])
        return new Promise(ok=>{
          v.onloadeddata=()=>ok(true);v.onerror=()=>ok(false)
          v.src=window.cameraFixtureURL;v.muted=true
        })
      })
      const frames=supported?await recording(page,0,until,hz):await decode(page,path,until)
      if(frames.length!==Math.ceil(until*hz))throw Error('Incomplete recording '+frames.length)
      writeFileSync(dest,JSON.stringify({clip,frames}))
      console.log(clip,supported?'browser':'opencv',frames.length,frames.filter(f=>f.r).length,
        ((performance.now()-before)/1000).toFixed(1)+'s')
    }catch(e){console.log(clip,e.message);errors.push(clip)}
    finally{await page.evaluate(()=>{window.obs?.close();URL.revokeObjectURL(window.cameraFixtureURL)})}
  }
  await input.dispose()
  if(errors.length)throw Error('Failed: '+errors.join(','))
  console.log('OK',clips.length)
})
