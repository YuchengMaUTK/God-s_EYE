// Independent simulated camera. Keep sticker coordinates outside the app.
import {mkdirSync,writeFileSync} from 'node:fs'
import {run} from '../../test/edge.mjs'
import {openObserver} from './harness.mjs'
import {home,list,play,turn} from '../cube.mjs'
import {scrambled} from './motion.mjs'
const root='assets/coach/relative'
mkdirSync(root,{recursive:true})
const cubes=[scrambled,...["L2 U B D' R U2 F B L' U F' D2 B R2","R U2 D F' B' L2 U' B2 R F L' D2",
  "F2 R B D' B2 R' U F L' U2 R D L B'"].map(s=>play(home,list(s)))]
const colours=[
  ['normal',[210,29,32],[250,129,15]],
  ['warm',[202,57,35],[249,105,25]],
  ['dim',[127,20,15],[158,77,16]],
  ['narrow',[171,42,30],[234,64,29]],
  ['compressed',[140,26,20],[224,40,30]],
  ['amber',[140,69,7],[236,116,12]],
  ['overlap',[198,39,27],[211,43,26]]
]
const angles=[[0,0,.28],[1,0,-Math.PI/2+.12],[-1,.1,-.34],[0,-Math.PI/2,Math.PI-.11],[2,0,Math.PI+.06],[0,Math.PI/2,Math.PI]]
const sets=[]
for(const [name,red,orange] of colours)for(const [id,start] of cubes.entries()){
  const inks={1:red,4:orange}
  const faces=angles.map(([u,pitch,roll],i)=>({state:start,inks,yaw:u*Math.PI/2+.08,pitch:pitch-.04,roll,
    x:227+i*37,y:205+i*8,s:558+41*i,light:.87+.03*i}))
  let state=start
  const live=list("L' U2 R B F' D R2 U'").map((m,i)=>{
    state=turn(state,m)
    return {state,inks,yaw:.57+Math.PI/2*(i%4),pitch:i<4?.51:-.46,light:[1,.88,1.06,.94][i%4]}
  })
  sets.push({name,id,faces,live})
}
await run('dist/GodsEye-Coach.html',async page=>{
  await openObserver(page)
  const result=await page.evaluate(async sets=>{
    const result=[]
    for(const {name,id,faces,live} of sets){
      await obs.reset()
      let t=0
      const groups=[],checks=[]
      const match=(x,y)=>{
        const nearest=feed.dots.map(p=>({...p,d:Math.hypot(p.x-x,p.y-y)})).sort((a,b)=>a.d-b.d)[0]
        return nearest.d<15?nearest.j:-1
      }
      for(const view of faces){
        const rows=[]
        let truth
        for(let n=0;n<3;n++){
          t+=.12
          const {face}=await obs.read(feed.draw({...view,t}),t,'face')
          if(!face||face.reason)continue
          const ids=face.cells.map((_,i)=>{
            const a=face.grid[i+Math.floor(i/3)],b=face.grid[i+Math.floor(i/3)+5]
            return match((a[0]+b[0])*320,(a[1]+b[1])*240)
          })
          if(ids.includes(-1)||new Set(ids).size!==9)throw Error('fixture not aligned')
          const row=ids.map(j=>view.state[j]).join('')
          if(truth&&row!==truth)throw Error('view changed')
          truth=row
          rows.push({cells:face.cells,quality:face.quality})
        }
        groups.push({truth,rows})
      }
      for(const view of live){
        t+=.45
        const {points,roi}=await obs.read(feed.draw({...view,t}),t)
        if(!points?.length)continue
        const truth=points.map(p=>view.state[match(640*(roi.x+((p.x+.5)/192-.5)*roi.w),480*(roi.y+((p.y+.5)/192-.5)*roi.h))]||'-')
        checks.push({points,truth})
      }
      result.push({name,id,groups,checks})
    }
    return result
  },sets)
  writeFileSync(root+'/virtual.json',JSON.stringify(result))
  console.log(result.length,'sets',result.filter(s=>s.groups.every(g=>g.rows.length>=2)).length,'complete')
})
