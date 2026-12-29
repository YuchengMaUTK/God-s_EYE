import test from 'node:test'
import assert from 'node:assert/strict'
import {checkState,home,play,list,FACES} from '../cube.mjs'
import {Scanner} from '../vision/scan-state.mjs'
import {frames,describe} from '../vision/evidence.mjs'
import {resolve} from '../vision/resolve.mjs'
const start=play(home,list("U2 F2 B D2 L' F R F U' R B D2 B' U F2 R"))
const label=c=>Array.from(FACES,f=>+(f===c))
const rows=state=>[...state].map(c=>({seen:true,mass:3,best:c,p:label(c),conf:1}))
function view(state,f,t){
  const {rows:r,ids}=f
  return {t,r,points:Array.from({length:27},(_,i)=>({i,p:label(state[ids[i]]),w:.85}))}
}
test('Arbitrary initial grips, no supplied scramble or goal',()=>{
  for(const first of frames){
    const other=frames.find(f=>f.ids.slice(0,27).every(x=>!first.ids.slice(0,27).includes(x)))
    const s=new Scanner()
    for(let i=0;i<4;i++)assert.equal(s.add(view(start,first,.1*i)).done,false)
    for(let i=0;i<5;i++)s.add(view(start,other,1.8+.1*i))
    assert.equal(s.status().state,start)
    assert(s.status().done)
  }
})
test('Identical timestamp, absent faces and isolated one-center observation never finish',()=>{
  const sc=new Scanner(),v=view(start,frames[0],0)
  for(let i=0;i<20;i++)sc.add(v)
  assert.equal(sc.status().seen,0)
  for(let i=1;i<=5;i++)sc.add({...v,t:i/10})
  assert.equal(sc.status().seen,27)
  assert(!sc.status().done)
  const flat=new Scanner()
  for(let i=0;i<20;i++)flat.add({...v,points:v.points.slice(0,9),t:i/10})
  assert.equal(flat.status().seen,0)
})
test('Cubie, twist, flip and parity checks cannot invent missing or unsupported colors',()=>{
  const evidence=rows(start)
  assert.equal(resolve(evidence).state,start)
  evidence[0].seen=false
  assert.equal(resolve(evidence),null)
  for(const swaps of [[[7,19]],[[5,7],[10,19]],[[8,9],[8,20]]]){
    const state=home.split('')
    for(const [a,b] of swaps)[state[a],state[b]]=[state[b],state[a]]
    assert(checkState(state.join('')))
    assert.equal(resolve(rows(state)),null)
  }
})
test('Ambiguous camera vote can be corrected only with real supporting evidence',()=>{
  const evidence=rows(start)
  const p=label(start[0]).map(v=>v?.47:0)
  p[(FACES.indexOf(start[0])+1)%6]=.53
  evidence[0]={...evidence[0],p,...describe(p)}
  assert.deepEqual(resolve(evidence),{state:start,changes:1})
  evidence[0].p=label(evidence[0].best)
  assert.equal(resolve(evidence),null)
})
