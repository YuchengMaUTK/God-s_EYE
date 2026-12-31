import assert from 'node:assert/strict'
import test from 'node:test'
import {FACES,home,play,turn} from '../cube.mjs'
import {frames} from '../vision/evidence.mjs'
import {TurnTracker,moves} from '../vision/turns.mjs'
import {permutation,mul,transpose,viewBasis,angle} from '../../src/adapters/puzzles/333/review/view-math.js'

// Feed only sticker observations to TurnTracker. The renderer can change
// which local labels it uses between frames without the physical cube moving.
const mask=faces=>Array.from(home,(_,i)=>i).filter(i=>faces.includes(home[i]))
function rig(s,r=viewBasis('right',26),dt=.043){
  const tracker=new TurnTracker(s)
  let t=0
  const log=[]
  function feed(state,visible,orientation=r,view=0){
    const {ids,rows}=frames[view]
    const points=[]
    for(const j of visible){
      const i=ids.indexOf(j)
      points.push({i,w:.925,d:.03,p:Array.from(FACES,f=>f===state[j]?.985:.003)})
    }
    const q=tracker.read({t:t+=dt,r:mul(orientation,transpose(rows)),points})
    log.push(...q.actions)
    return q
  }
  return {tracker,feed,log}
}

// Construct repeatable cases without selecting by tracker output. For each
// direction choose 30 scrambles/slot pairs where either glimpse by itself
// leaves several legal one-turn explanations, but both together leave one.
function examples(){
  let seed=17
  const rand=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0
  const cases=[]
  for(const m of ['F',"F'",'F2','D',"D'",'D2']){
    let found=0
    const visible=mask(m[0]==='F'?'UR':'UF')
    const r=viewBasis(m[0]==='F'?'right':'front',26)
    const perm=permutation(m)
    const rest=visible.filter(i=>perm[i]===i)
    for(let q=0;q<500&&found<30;q++){
      const s=play(home,Array.from({length:14},()=>moves[rand()%18]))
      const next=turn(s,m),changed=visible.filter(i=>next[i]!==s[i])
      const pool=moves.map(n=>turn(s,n)).filter(x=>rest.every(i=>x[i]===next[i]))
      const possible=(...slots)=>pool.filter(x=>slots.every(j=>x[j]===next[j])).length
      for(const a of changed)for(const b of changed){
        if(found>=30||a>=b||possible(a)<2||possible(b)<2||possible(a,b)!==1)continue
        cases.push({s,next,m,r,visible,rest,a,b})
        found++
      }
    }
    assert.equal(found,30)
  }
  return cases
}
const examplesByMove=examples()
test('F and D unseen: two individually ambiguous glimpses repeated on adjacent strips can resolve a turn',()=>{
  for(const {s,next,m,r,visible,rest,a,b} of examplesByMove){
    const {feed,log,tracker}=rig(s,r)
    for(let k=0;k<6;k++)feed(s,visible)
    for(let k=0;k<11;k++)feed(next,rest.concat(k%2?a:b))
    assert.deepEqual(log,[m])
    assert.equal(tracker.state,next)
  }
})
test('No guess for hidden, ambiguous, unobserved-before, temporary or contradicted stripe colours',()=>{
  for(const {s,next,r,visible,rest,a,b} of examplesByMove.filter((_,k)=>k%30===0)){
    for(const scenario of ['none','tie','unseen','glitch','conflict','gap','one-centre']){
      const {feed,log,tracker}=rig(s,r)
      for(let k=0;k<6;k++)feed(s,scenario==='unseen'?rest:visible)
      if(scenario==='gap')tracker.gap()
      for(let k=0;k<15;k++){
        if(scenario==='none')feed(next,rest)
        else if(scenario==='tie')feed(next,rest.concat(a))
        else if(scenario==='glitch')feed(next,rest.concat(k===5?b:a))
        else if(scenario==='conflict'&&k%3===2)feed(s,visible)
        else if(scenario==='one-centre')feed(next,rest.filter(i=>i!==4).concat(k%2?a:b))
        else feed(next,rest.concat(k%2?a:b))
      }
      assert.deepEqual(log,[],scenario)
      assert.equal(tracker.state,s)
    }
  }
})
test('Physical coordinates survive the fit changing local frame during a hidden turn',()=>{
  for(const dt of [1/15,1/24,1/30,1/60]){
    const {s,next,m,r,visible,rest,a,b}=examplesByMove[0]
    const {feed,log}=rig(s,r,dt)
    for(let k=0;k<5;k++)feed(s,visible)
    for(let k=0;k<.42/dt;k++){
      const q=feed(next,rest.concat(k%2?a:b),r,k%24)
      assert(q.rotation&&angle(q.rotation,r)<1e-6)
    }
    assert.deepEqual(log,[m])
  }
})
test('Rotation follows regrips without recording turns, stays empty on lost or unanchored imagery',()=>{
  const {s}=examplesByMove[0]
  const {feed,log,tracker}=rig(s)
  for(let k=0;k<96;k++){
    const yaw=k*360/96,r=viewBasis('front',25,yaw)
    const sides=Array.from('FRBL').filter((_,i)=>Math.cos((yaw-90*i)*Math.PI/180)>.3)
    const q=feed(s,mask('U'+sides.join('')),r,k%24)
    assert(q.rotation&&angle(q.rotation,r)<1e-6)
  }
  assert.deepEqual(log,[])
  assert.equal(feed(s,[]).rotation,null)
  assert.equal(tracker.read({t:tracker.last}).rotation,null)
  const flat=rig(home)
  for(let k=0;k<5;k++)assert.equal(flat.feed(home,mask('F')).rotation,null)
  assert(flat.feed(home,mask('UF')).rotation)
  for(let k=0;k<18;k++)flat.feed(home,[])
  for(let k=0;k<5;k++)assert.equal(flat.feed(home,mask('F')).rotation,null)
})
