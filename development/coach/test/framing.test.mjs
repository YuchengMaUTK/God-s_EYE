import test from 'node:test'
import assert from 'node:assert/strict'
import {Framing,projectBounds} from '../vision/framing.mjs'

const roi={x:.35,y:.6,w:.6,h:.8}
const cam=[1,0,0,0,1,0,0,0,1,95.5,95.5,32,0]
const check=(box,want)=>want.forEach((x,i)=>assert(Math.abs(box[i]-x)<1e-8))

test('box is projected into the whole image including ROI offset, scale, perspective and clipping',()=>{
  check(projectBounds(cam,roi),[.2,.4,.5,.8])
  const perspective=[...cam]
  perspective[9]+=16
  perspective[12]=1/6
  check(projectBounds(perspective,{...roi,y:.79}),[.2,.79-.2/.75,.6,.79+.2/.75])
  // A 45 degree roll increases the axis-aligned extents on both axes.
  const k=Math.SQRT1_2,roll=[k,k,0,-k,k,0,0,0,1,...cam.slice(9)]
  check(projectBounds(roll,roi),[.35-.15/k,.6-.2/k,.35+.15/k,.6+.2/k])
  assert.equal(projectBounds([...cam.slice(0,12),.8],roi),null)
  assert.equal(projectBounds(cam,{...roi,w:NaN}),null)
})

const centre=[.3,.3,.7,.7]
const edges={top:[.3,.06,.7,.46],bottom:[.3,.6,.7,1.01],left:[.03,.3,.43,.7],right:[.56,.3,.96,.7]}
test('unmirrored side warning debounces, holds in the hysteresis band and releases in the centre',()=>{
  for(const [side,box] of Object.entries(edges)){
    const f=new Framing()
    assert.equal(f.read({t:0,box}).side,'')
    assert.equal(f.read({t:.03,box:centre}).side,'')
    assert.equal(f.read({t:.1,box}).side,'')
    assert.equal(f.read({t:.16,box}).side,side)
    assert.equal(f.read({t:.2,box:box.map(x=>Math.max(.1,Math.min(.9,x)))}).side,side)
    assert.equal(f.read({t:.25,box:centre}).side,side)
    assert.equal(f.read({t:.4,box:centre}).side,'')
  }
})

test('corner warnings do not flicker and become directional again when the closer edge changes',()=>{
  const f=new Framing()
  f.read({t:0,box:edges.bottom})
  assert.equal(f.read({t:.06,box:edges.bottom}).side,'bottom')
  for(const t of [.1,.2,.3])assert.equal(f.read({t,box:[.06,.6,.4,.93]}).side,'bottom')
  f.read({t:.35,box:edges.left})
  assert.equal(f.read({t:.42,box:edges.left}).side,'left')
})

test('brief occlusion retains the warning longer than the box, stale frames cannot restore it',()=>{
  const f=new Framing(),box=edges.bottom
  f.read({t:1,box})
  assert.deepEqual(f.read({t:1.1,box}),{side:'bottom',box})
  assert.deepEqual(f.read({t:1.25}),{side:'bottom',box})
  assert.deepEqual(f.read({t:1.4}),{side:'bottom',box:null})
  assert.deepEqual(f.read({t:1.72}),{side:'',box:null})
  assert.deepEqual(f.read({t:1.3,box}),{side:'',box:null})
  f.read({t:2,box})
  f.reset()
  assert.equal(f.read({t:2.1,box}).side,'')
})
