import {build} from 'esbuild'
import {installCamera} from './fixture.mjs'
export async function openObserver(page){
  await page.evaluate(installCamera)
  const {outputFiles}=await build({entryPoints:['coach/vision/camera.mjs'],bundle:true,format:'iife',globalName:'helper',write:false})
  await page.addScriptTag({content:outputFiles[0].text})
  return page.evaluate(async()=>{window.obs=new window.helper.Vision();return obs.start()})
}
export async function capture(page,views){
  return page.evaluate(async seq=>{
    await obs.reset()
    const output=[]
    for(const {t,...desc} of seq)output.push(await obs.read(feed.draw({...desc,t}),t))
    return output
  },views)
}
export async function recording(page,from,to,hz){
  return page.evaluate(async(start,end,hz)=>{
    await obs.reset()
    const out=[],v=document.getElementById('film')
    const video=document.createElement('video')
    video.muted=true;video.playsInline=true
    await new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=()=>reject(Error('缺少本地示例'));video.src=window.cameraFixtureURL||v.src})
    end=Math.min(video.duration,end)
    for(let i=0;i<(end-start)*hz;i++){
      const t=start+i/hz
      await new Promise(resolve=>{video.onseeked=resolve;video.currentTime=t})
      out.push(await obs.read(video,t))
    }
    return out
  },from,to,hz)
}
export async function setVideo(page,path){
  const {readFileSync}=await import('node:fs')
  await page.evaluate(str=>{
    if(window.cameraFixtureURL)URL.revokeObjectURL(window.cameraFixtureURL)
    const data=Uint8Array.fromBase64?Uint8Array.fromBase64(str):Uint8Array.from(atob(str),c=>c.charCodeAt(0))
    window.cameraFixtureURL=URL.createObjectURL(new Blob([data],{type:'video/mp4'}))
  },readFileSync(path).toString('base64'))
}
export function benchmark(data){
  const sorted=data.map(x=>x.timing.reduce((a,b)=>a+b,0)).sort((a,b)=>a-b)
  return {frames:sorted.length,pose:data.filter(x=>x.r).length,
    meanMs:+(sorted.reduce((a,b)=>a+b,0)/sorted.length).toFixed(2),
    p95:+sorted[Math.floor(sorted.length*.95)].toFixed(2)}
}
