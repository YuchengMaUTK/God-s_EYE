import test from 'node:test'
import assert from 'node:assert/strict'
import {makePatches,decodeColour} from '../vision/legacy-colour.mjs'
import {chooseReading,FaceBurst} from '../vision/face-burst.mjs'

const grid=Array.from({length:16},(_,i)=>[i%4/3,Math.floor(i/4)/3])
const image={width:120,height:90,data:Uint8Array.from({length:120*90*4},(_,i)=>[22,110,249,255][i%4])}
test('Local RGB, binary mask, original 90% and optional square resize',()=>{
  const mask=new Uint8Array(120*90).fill(255)
  for(let y=0;y<90;y++)for(let x=0;x<14;x++)mask[y*120+x]=0
  const a=makePatches(image,grid,mask)
  const b=makePatches(image,grid,mask,true)
  assert.deepEqual(a.areas,b.areas)
  assert.equal(a.areas[0],25*28)
  assert.equal(b.areas[1],37*28)
  assert.equal(a.patches.length,9*4*64*64)
  assert.equal(a.patches[12288+32],0)
  assert.equal(b.patches[12288+32],1)
  assert.equal(b.patches[32*64+4],0)
  assert.deepEqual([0,1,2,3].map(i=>Math.round(255*a.patches[i*4096+32*64+46])),[22,110,249,255])
})
test('100 native pixels accepted, 99 rejected, no synthetic border support',()=>{
  const mask=new Uint8Array(120*90)
  for(let y=10;y<20;y++)mask.fill(255,y*120+10,y*120+20)
  // In the large cell 100 pixels fail the separate 15% rule.
  assert.equal(makePatches(image,grid,mask).areas[0],0)
  const small=grid.map(([x,y])=>[x*.6,y*.8])
  assert.equal(makePatches(image,small,mask).areas[0],100)
  mask[1215]=0
  for(const square of [true,false])assert.equal(makePatches(image,small,mask,square).areas[0],0)
})
test('Old A classes and confidence rejection, including missing masks',()=>{
  const prob=new Float32Array(9*7)
  for(let i=0;i<7;i++)prob[8*i]=1
  prob[49]=.69;prob[50]=.31;prob[56]=1
  assert.equal(decodeColour(prob,[100,100,100,100,100,100,100,100,0]).map(r=>r.colour).join(''),'UDFBRL---')
})
test('Keep manual changes on method switch and do not replace a confirmed face',()=>{
  const samples=s=>Array.from(s,colour=>({colour}))
  const shot={legacy:{native:samples('DDDDDDDDD'),stretch:samples('BBB-BBBBB')},coach:'FFFFFFFFF',edits:{1:'R'},colors:'DRDDDDDDD',confirmed:true}
  chooseReading(shot,'native')
  assert.equal(shot.confirmed,true)
  chooseReading(shot,'stretch')
  assert.equal(shot.colors,'BRB-BBBBB')
  assert.equal(shot.confirmed,false)
  chooseReading(shot,'coach')
  assert.equal(shot.colors,'FRFFFFFFF')
})
test('A reader switch cannot drop the captured centre or override a manual correction',()=>{
  const samples=s=>Array.from(s,colour=>({colour}))
  const shot={slot:'F',colors:'FFFFFUUUU',legacy:{native:samples('DDDD-DDDD'),stretch:samples('RRRRRRRRR')},coach:'FFFFFUUUU'}
  chooseReading(shot,'native')
  assert.equal(shot.colors,'DDDDFDDDD')
  chooseReading(shot,'stretch')
  assert.equal(shot.colors,'RRRRFRRRR')
  shot.edits={4:'B'}
  chooseReading(shot,'coach')
  assert.equal(shot.colors,'FFFFBUUUU')
})
test('Association between full image and best face survives the burst',()=>{
  const burst=new FaceBurst()
  for(const captureId of [4,5,6])burst.add({grid,captureId,quality:captureId===5?10:1,photo:{},
    cells:Array.from({length:9},()=>({p:[1,0,0,0,0,0],rgb:[240,240,240],w:1}))},captureId*100)
  assert.equal(burst.finish(630,[]).shot.captureId,5)
})

test('Slow camera can finish an in-flight exposure but cannot reuse a stale or post-shutter frame',()=>{
  const b=new FaceBurst(true)
  const cells=Array.from({length:9},()=>({p:[1,0,0,0,0,0],rgb:[238,239,240],w:1}))
  const face={grid,photo:{},cells,quality:1}
  b.add(face,2000)
  assert(b.needsLastFrame(3000,2800,3600))
  assert(!b.needsLastFrame(3000,3010,3600))
  assert(!b.needsLastFrame(3000,2400,3600))
  b.add(face,2800)
  assert(b.finish(3000,[]).shot)
  assert(b.finish(3400,[]).error)
})
