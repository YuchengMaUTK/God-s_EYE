// Colour-only paired replay. The manually located quad is common to every
// condition, so difficult captures that would fail the shutter are not dropped.
// Run light-clips.py, light-net.py, then this script from development.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {Engine} from '../../src/adapters/puzzles/333/vision/engine.js'
import {Lighting} from '../vision/lighting.mjs'
import {readGrid} from '../vision/face-grid.mjs'
import {readShot,classifyBatch} from '../vision/face-burst.mjs'
import {FACES} from '../cube.mjs'

const lamp=process.argv.includes('--lamp')
const dir='assets/coach/light-abc/'+(lamp?'lamp/':''),original='assets/coach/colour-real-v1/'
const load=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''))
const e=new Engine()
await e.start({bytes:n=>readFileSync('assets/private/'+n)})
const data=readFileSync(dir+'coach.f32'),stride=29*2304
const sessions=new Map(),obs=load(dir+'clips.json')
let offset=0
for(const {id,clip,frames} of obs){
  if(!sessions.has(clip))sessions.set(clip,[])
  const seq=sessions.get(clip)
  const delay=seq.length*1.12
  const input=frames.map(({H,normal,t,file,side,fx,cx,cy})=>{
    const point=(x,y)=>{
      x+=1.5;y+=1.5
      const z=H[2][0]*x+H[2][1]*y+1
      return [0,1].map(k=>(H[k][0]*x+H[k][1]*y+H[k][2])/z)
    }
    const c=[];c[9]=cx;c[10]=cy;c[11]=fx;c[12]=1
    const rgba=readFileSync(dir+file)
    const pred=new Float32Array(data.buffer,data.byteOffset+offset,stride)
    offset+=stride*4
    return {t:delay+t,c,rgba,side,row:e.unpack(pred,rgba),projection:{point,normal}}
  })
  seq.push({id,input})
}
assert.equal(offset,data.length)
function condition(mode,diagnose=false){
  const out={}
  for(const seq of sessions.values()){
    const light=mode==='A'?null:new Lighting(mode)
    const shots=[]
    for(const {id,input} of seq){
      let detected=0,lit=0,affected=0
      const rows=input.map(({t,c,row,rgba,side,projection})=>{
        light?.begin(t)
        if(light?.sources.length)lit++
        const frame=readGrid(c,row,rgba,{x:.5,y:.5,w:1,h:1},{width:side},light,projection)
        assert(frame,id)
        for(const v of frame.cells){
          if(v.glare>.08)detected++
          if(v.risk>.05)affected++
        }
        return frame
      })
      const best=rows.reduce((a,b)=>b.quality>a.quality?b:a)
      const shot=readShot(rows,best,shots)
      shots.push(shot)
      out[id]={shot,detected,lit,affected,frames:rows.length,direction:light?.sources[0]?.l,
        selected:shot.cells.filter(c=>c.samples.length<rows.length).length}
      if(diagnose)out[id].detail=shot.cells.map((c,i)=>({
        selected:c.samples.length<rows.length,
        glare:rows.filter(r=>r.cells[i].glare>.08).length,
        observed:rows.map(r=>{const p=r.cells[i].p;return 'WRGYOB'[p.indexOf(Math.max(...p))]}).join(''),
        rgb:rows.map(r=>r.cells[i].rgb)
      }))
    }
    classifyBatch(shots)
    for(const {id} of seq){
      const q=out[id]
      q.colors=Array.from(q.shot.colors,c=>'WRGYOB'[FACES.indexOf(c)]||'?').join('')
      delete q.shot
    }
  }
  return out
}
const modes=['A','B','C']
const outputs=Object.fromEntries(modes.map(m=>[m,condition(m)]))
const scores=Object.fromEntries(modes.map(m=>[m,[]]))
// Measure from identical unpacked tensors with the timed order rotated.
for(let n=0;n<12;n++)for(let k=0;k<3;k++){
  const m=modes[(n+k)%3],s=performance.now()
  const o=condition(m)
  if(n>=3)scores[m].push((performance.now()-s)/(offset/(4*stride)))
  assert.deepEqual(o,outputs[m])
}
// Only now read the human colours. No label or scramble is used upstream.
const truth=load(original+'cohort.json')
const trace=condition('C',true)
assert.equal(truth.length,obs.length)
const cells=truth.flatMap(({id,truth,clip})=>Array.from(truth,(label,i)=>({
  id,clip,i,label,multi:outputs.A[id].frames>1,
  ...Object.fromEntries(modes.map(m=>[m,outputs[m][id].colors[i]]))
}))).filter(c=>c.label!=='?')
const stats=(rows,m)=>{
  const n=f=>rows.filter(f).length
  return {n:rows.length,correct:n(c=>c[m]===c.label),wrong:n(c=>c[m]!=='?'&&c[m]!==c.label),
    reject:n(c=>c[m]==='?'),red:n(c=>c.label==='R'),orange:n(c=>c.label==='O'),
    RtoO:n(c=>c.label==='R'&&c[m]==='O'),OtoR:n(c=>c.label==='O'&&c[m]==='R'),
    rescued:n(c=>c[m]===c.label&&c.A!==c.label),regressed:n(c=>c[m]!==c.label&&c.A===c.label)}
}
const warm=c=>'RO'.includes(c.label)
const filters={all:()=>true,multi:c=>c.multi,warm,red:c=>c.label==='R',orange:c=>c.label==='O',
  multiWarm:c=>c.multi&&warm(c),warmCenters:c=>c.i===4&&warm(c),white:c=>c.label==='W'}
const results={}
for(const m of modes){
  const reads=Object.values(outputs[m]),count=k=>reads.reduce((s,q)=>s+q[k],0)
  const full=truth.filter(q=>!q.truth.includes('?'))
  results[m]={...Object.fromEntries(Object.entries(filters).map(([k,f])=>[k,stats(cells.filter(f),m)])),
    frames:count('frames'),detected:count('detected'),lit:count('lit'),affected:count('affected'),
    selected:count('selected'),readMs:scores[m].sort((a,b)=>a-b)[4],
    full:full.length,allNineCorrect:full.filter(q=>outputs[m][q.id].colors===q.truth).length}
}
const changes=cells.filter(c=>c.A!==c.B||c.A!==c.C)
const confused=cells.filter(c=>warm(c)&&c.label!==c.A&&'RO'.includes(c.A))
  .map(c=>({...c,...trace[c.id].detail[c.i]}))
const report={views:obs.length,videos:sessions.size,results,changes,outputs,confused}
if(lamp){
  const directions=load(dir+'directions.json'),errors=[]
  for(const [id,{direction}] of Object.entries(outputs.C)){
    if(!direction)continue
    const cos=direction.reduce((a,x,i)=>a+x*directions[id][i],0)
    errors.push(Math.acos(Math.min(1,Math.max(-1,cos)))*180/Math.PI)
  }
  errors.sort((a,b)=>a-b)
  report.lamp={available:errors.length,median:errors[errors.length>>1],p95:errors[Math.floor(errors.length*.95)]}
  console.log(report.lamp)
}
writeFileSync(dir+'result.json',JSON.stringify(report,null,2))
console.log('videos',sessions.size,'faces',obs.length)
console.table(modes.flatMap(m=>['all','multiWarm','warmCenters','white'].map(k=>({m,k,...results[m][k]}))))
console.table(modes.map(m=>{const {frames,detected,lit,affected,selected,readMs,full,allNineCorrect}=results[m]
  return {m,frames,detected,lit,affected,selected,readMs,full,allNineCorrect}}))
console.log('changed',changes.length,'confused',confused.length,'selected',confused.filter(x=>x.selected).length,
 'any glare',confused.filter(x=>x.glare).length,'always opposite',confused.filter(x=>[...x.observed].every(v=>v===x.A)).length)
