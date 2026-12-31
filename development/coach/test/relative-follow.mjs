// node coach/test/relative-follow.mjs afternoon_01 ...
// Use the same offline reader as relative-capture. Keep t on the original
// video time axis, not relative to the beginning of the sampled interval.
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {run} from '../../test/edge.mjs'
import {openObserver,recording} from './harness.mjs'

const dir=resolve('../../../plans/GodsEye867_real_20261213')
const out='assets/coach/relative/follow'
const load=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''))
const source=load(join(dir,'local57/input.json'))
const ids=[...new Set(process.argv.slice(2))]
if(!ids.length)throw Error('Supply one or more local57 clip names')
const jobs=ids.map(clip=>{
  if(!Object.hasOwn(source,clip)||!/^[a-zA-Z0-9_-]+$/.test(clip))throw Error('Unknown clip '+clip)
  const path=join(dir,'local57/clips',source[clip].file)
  const first=load(join(dir,'reports/live_mixed',clip+'.json')).event_frames?.[0]?.[1]
  if(!existsSync(path)||!Number.isFinite(first)||first<0)throw Error('Missing video or event time '+clip)
  return {clip,path,start:first+.25}
})
mkdirSync(out,{recursive:true})
await run('dist/GodsEye-Coach.html',async page=>{
  const input=await page.evaluateHandle(()=>document.createElement('input'))
  await input.evaluate(e=>e.type='file')
  const errors=[]
  for(const {clip,path,start} of jobs){
    const dest=join(out,clip+'.json')
    if(existsSync(dest)&&load(dest).frames?.[0]?.t===start)continue
    try{
      await openObserver(page)
      await input.uploadFile(path)
      await input.evaluate(e=>{window.cameraFixtureURL=URL.createObjectURL(e.files[0])})
      // recording clips the end to the stream duration and passes the
      // absolute media time of each seek to obs.read.
      const frames=(await recording(page,start,start+12,4)).filter(f=>f.t<start+12)
      if(!frames.length||frames.some((f,i)=>Math.abs(f.t-start-i/4)>1e-6))throw Error('Invalid times')
      writeFileSync(dest,JSON.stringify({clip,frames}))
      console.log(clip,frames.length,frames.filter(f=>f.r).length,start,frames.at(-1).t)
    }catch(e){console.log(clip,e.message);errors.push(clip)}
    finally{await page.evaluate(()=>{window.obs?.close();URL.revokeObjectURL(window.cameraFixtureURL)})}
  }
  await input.dispose()
  if(errors.length)throw Error('Failed: '+errors.join(','))
})
