import test from 'node:test'
import assert from 'node:assert/strict'
import {Lighting,LiveColours,inspect,reflected,preferred,wash} from '../vision/lighting.mjs'
import {readShot} from '../vision/face-burst.mjs'

const c=[1,0,0,0,1,0,0,0,1,96,96,24,.08]
const front=[0,0,1],tilted=[-.5,0,Math.sqrt(.75)]
const red=[200,27,20],white=[236,240,244]
const p=[0,.98,0,0,.02,0]
const flash=[255,172,136]
const patch=(fn,n=25)=>inspect([0,1,2].map(k=>Array.from({length:n},(_,i)=>fn(i)[k])))
const sample=patch(i=>[6,7,11,12,16,17].includes(i)?flash:red)
const vote=(env,t,n=tilted)=>{
  env.begin(t)
  return env.rate(sample,n,96,96,c,.95)
}
test('Reflection is in unmirrored camera coordinates and angles double in the incidence plane',()=>{
  const v=reflected(tilted,96,96,c)
  assert(Math.abs(v[0]+Math.sqrt(.75))<1e-9)
  assert(Math.abs(v[2]-.5)<1e-9)
  assert(reflected(front,120,96,c)[0]>0)
  assert.equal(reflected([0,0,-1],96,96,c),null)
})
test('White, uniform red, isolated pixels and a rim logo do not vote for a lamp',()=>{
  assert.equal(patch(()=>white).signal,0)
  assert.equal(patch(()=>red).signal,0)
  assert.equal(patch(i=>i===12?white:red).signal,0)
  assert.equal(patch(i=>i<6?white:red,16).signal,0)
  assert.equal(patch(i=>i<5?white:red).signal,0)
  assert.equal(wash(white,[255,255,255]),0)
  assert.deepEqual(sample.rgb,red)
  assert(sample.signal>.9)
})
test('Multiple points in one photo and isolated flashes do not establish a source',()=>{
  const env=new Lighting()
  for(const t of [0,0,0,.07,.88,1.7])assert.equal(vote(env,t),0)
  env.begin(1.8)
  assert.equal(env.sources.length,0)
  for(const t of [2.5,2.58,2.66])assert.equal(vote(env,t),0)
  assert(vote(env,2.74)>.7)
  assert.equal(vote(env,2.82,front),0)
  env.resume()
  env.begin(0)
  assert.equal(env.sources.length,1)
  env.begin(19)
  assert.equal(env.sources.length,0)
})
test('The local-only control keeps no direction and two distant light peaks can coexist',()=>{
  const local=new Lighting('B'),env=new Lighting()
  for(const t of [0,.08,.16,.24,.32,.40,.48,.56]){
    const n=t<.3?front:tilted
    vote(env,t,n);vote(local,t,n)
  }
  assert.equal(local.sources.length,0)
  assert.equal(env.sources.length,2)
})
test('Multi-frame fusion discards washed-out RGB, votes and calibration samples together',()=>{
  const clean={rgb:red,p,w:.95,glare:0,risk:0}
  const bright={rgb:flash,p:[0,.04,0,0,.96,0],w:.95,glare:.5,risk:.97}
  const rows=[clean,bright,bright].map(c=>({cells:Array(9).fill(c)}))
  const shot=readShot(rows,rows[0])
  assert.equal(shot.colors,'R'.repeat(9))
  for(const v of shot.cells){
    assert.deepEqual(v.rgb,red)
    assert.equal(v.samples.length,1)
  }
  const same=[bright,bright]
  assert.equal(preferred(same),same)
  const mild={...bright,rgb:[232,96,58],glare:.21}
  assert(preferred([clean,mild])[1].keep<preferred([clean,{...mild,risk:0}])[1].keep)
})
test('No warm colour is copied across a turn, delay, change of view or missing observation',()=>{
  const batch=(rgb,p0=p,dx=0)=>Array.from({length:9},(_,i)=>({
    x:i%3+dx,y:Math.floor(i/3),size:1,n:front,point:{rgb,w:.9,p:p0},w:.9,p:p0,rgb,glare:0,risk:0
  }))
  const run=(kind)=>{
    const h=new LiveColours()
    h.apply(batch(red),0);h.apply(batch(red),.06)
    if(kind==='missing')h.apply([],.08)
    const next=batch(flash,kind==='turn'?[0,.02,0,0,.98,0]:p,kind==='view'?.5:0)
    h.apply(next,kind==='delay'?.32:.12)
    return next[0].point
  }
  const same=run('same')
  assert.deepEqual(same.rgb,red)
  assert(same.w<.9)
  assert.equal(same.p,p)
  for(const kind of ['turn','delay','view','missing'])assert.deepEqual(run(kind).rgb,flash)
})
