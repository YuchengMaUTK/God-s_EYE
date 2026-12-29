import {run} from '../../test/edge.mjs'
import {scanViews} from './fixture.mjs'
import {openObserver} from './harness.mjs'
import {play,list,home} from '../cube.mjs'
import {writeFileSync} from 'node:fs'
const start=play(home,list("R2 F L U B2 R' U2 D L2 B D' R U' F' L2"))
await run('dist/GodsEye-Coach.html',async page=>{
  console.log(await openObserver(page))
  const seq=scanViews(start)
  const frames=await page.evaluate(async items=>{
    const results=[]
    for(const view of items){
      const canvas=feed.draw(view)
      const item=await obs.read(canvas,view.t)
      if(!results.length)item.screen=canvas.toDataURL('image/jpeg',.93)
      results.push(item)
    }
    obs.close()
    return results
  },seq)
  const [f]=frames
  writeFileSync('assets/coach/input.jpg',Buffer.from(f.screen.split(',')[1],'base64'));delete f.screen
  console.log('processed',frames.length,'fit',frames.filter(a=>a.points).length,'temporal ms',frames.slice(5).reduce((s,a)=>s+a.timing.reduce((x,y)=>x+y),0)/(frames.length-5))
  console.log('first',f.roi,f.r?.map(x=>+x.toFixed(2)),f.fit,f.points?.map(p=>[p.i,p.p.indexOf(Math.max(...p.p)),+p.w.toFixed(2)]))
  writeFileSync('assets/coach/data.json',JSON.stringify({start,frames,seq}))
})
