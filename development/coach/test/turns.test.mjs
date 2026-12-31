import test from 'node:test'
import assert from 'node:assert/strict'
import {FACES,home,play,list,turn,guideStep} from '../cube.mjs'
import {scrambled,outer} from './motion.mjs'
import {TurnTracker} from '../vision/turns.mjs'
import {frames} from '../vision/evidence.mjs'
import {normalize} from './normalize.mjs'
function rig(initial=scrambled){
  let time=0
  const reader=new TurnTracker(initial)
  const recorded=[]
  function show(state,{view=0,n=7,cells=27,noise=0,gap=0,dt=.060,peak=.985}={}){
    const {ids,rows:r}=frames[view]
    time+=gap
    let q
    for(let j=0;j<n;j++){
      const points=Array.from({length:cells},(_,i)=>({
        i,p:Array.from(FACES,c=>c===state[ids[i]]?peak:(1-peak)/5),w:.91,d:noise
      }))
      q=reader.read({r,t:time,points})
      recorded.push(...q.actions)
      time+=dt
    }
    return q
  }
  return {recorded,reader,show}
}
test('All 18 turns and 24 whole-cube regrips. No target move or solved end state',()=>{
  const {recorded,reader,show}=rig()
  let s=scrambled
  for(let i=0;i<24;i++)show(s,{view:i})
  assert.deepEqual(recorded,[])
  for(let k=0;k<outer.length;k++){
    s=turn(s,outer[k])
    show(s,{view:k})
    assert.equal(reader.state,s)
  }
  assert.deepEqual(recorded,outer)
})
test('Half turns and repeated quarters give the same state, reversing is a real move',()=>{
  const {recorded,show,reader}=rig()
  let s=scrambled
  for(const m of list("R R F' F' D D'")){
    s=turn(s,m);show(s)
  }
  assert.deepEqual(normalize(recorded),list("R2 F2 D D'"))
  assert.equal(reader.state,play(scrambled,list('R2 F2')))
})
test('A transient prediction, duplicate timestamps and a long occlusion cannot commit a turn',()=>{
  const {reader,show,recorded}=rig()
  show(scrambled)
  show(turn(scrambled,'R'),{n:1})
  assert.equal(reader.read({t:reader.last}).status,'stale')
  show(home,{n:9,cells:2})
  show(scrambled,{gap:1})
  assert.deepEqual(recorded,[])
  assert.equal(reader.state,scrambled)
})
test('An invisible back turn waits for evidence; an ordered two-move gap is recoverable',()=>{
  const {show,recorded,reader}=rig()
  const s=turn(scrambled,'D')
  show(scrambled)
  show(s,{cells:9})
  assert.equal(recorded.length,0)
  show(s)
  assert.equal(reader.state,s)
  const next=play(s,list("F' R"))
  show(next,{n:13,gap:.33})
  assert.deepEqual(recorded,list("D F' R"))
  assert.equal(reader.state,next)
})
test('A single hidden turn with identical visible colors cannot be inferred',()=>{
  const {show,recorded}=rig(home)
  show(home)
  show(turn(home,'U'),{cells:9})
  assert.deepEqual(recorded,[])
})
test('Sparse rear edge needs confirmed before and after observations',()=>{
  const s=turn(home,'D')
  const unseen=rig(home),seq=rig(home)
  unseen.show(s,{cells:16,n:10})
  assert.deepEqual(unseen.recorded,[])
  seq.show(home,{cells:16})
  seq.show(s,{cells:16,n:2})
  assert.deepEqual(seq.recorded,[])
  seq.show(s,{cells:16,n:5})
  assert.deepEqual(seq.recorded,['D'])
})
test('Returning to a solved state does not automatically end a tracker',()=>{
  const {show,recorded}=rig(turn(home,'L'))
  show(home);show(turn(home,'U'))
  assert.deepEqual(recorded,list("L' U"))
})
test('Two consecutive informative frames can be 300–900 ms apart, without stitching across sleep',()=>{
  for(const dt of [.24,.30,.60,.90]){
    const {show,recorded}=rig()
    const first=turn(scrambled,'R')
    show(scrambled,{dt})
    show(first,{dt})
    show(play(first,list('F L')),{dt})
    assert.deepEqual(recorded,['R','F','L'])
  }
  const {show,recorded}=rig()
  show(turn(scrambled,'R'),{n:1})
  show(turn(scrambled,'R'),{n:1,gap:2})
  assert.deepEqual(recorded,[])
})
test('Moderate but consistent evidence can confirm a turn. One visible centre alone cannot unlock long recovery',()=>{
  for(const [seq,peak] of [['L',.71],['R F',.85]]){
    const {show,recorded}=rig()
    show(scrambled,{peak})
    show(play(scrambled,list(seq)),{n:18,peak})
    assert.deepEqual(recorded,list(seq))
  }
  const {show,recorded}=rig()
  show(play(scrambled,list('R F L')),{cells:9,n:44})
  assert.deepEqual(recorded,[])
})
test('Recover a 3 or 4 turn gap from the cube itself and continue after a regrip',()=>{
  for(const seq of ['R F L','B2 L F D']){
    const {reader,show,recorded}=rig()
    show(scrambled)
    const state=play(scrambled,list(seq))
    for(const view of [0,11,18])show(state,{view,n:12})
    assert.equal(reader.state,state)
    assert.deepEqual(recorded,list(seq))
    show(turn(state,'U'),{view:4})
    assert.deepEqual(recorded,list(seq+' U'))
  }
})
test('Unrelated observations outside recovery range never silently replace the initial cube',()=>{
  const {show,reader,recorded}=rig()
  for(const view of [0,11,18])show(home,{view,n:30})
  assert.deepEqual(recorded,[])
  assert.equal(reader.state,scrambled)
})
test('Guidance accepts 180° as a single move or two quarters in either direction',()=>{
  const next=turn(scrambled,'U2')
  const group={path:['U2','R'],n:0,expected:[scrambled,next,turn(next,'R')]}
  for(const word of ["U'","U"]){
    const a=guideStep(group,turn(scrambled,word))
    assert.equal(a.partial,word)
    assert.equal(a.n,0)
    assert.deepEqual(guideStep(a,next),guideStep(group,next))
    assert.equal(guideStep(a,scrambled).n,0)
  }
  assert.equal(guideStep(group,turn(scrambled,'L')),null)
})
