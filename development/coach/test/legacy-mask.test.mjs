import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {legacyMask} from '../vision/legacy-mask.mjs'

const width=113,height=71
const image={width,height,data:Uint8ClampedArray.from({length:4*width*height},(_,i)=>Math.floor(i*79.1)%251)}
const hash=b=>createHash('sha256').update(b).digest('hex')
const box=(w,h,score)=>({data:new Float32Array([w*.4,h*.7,w*.5,h*.4,score])})

// Byte references cross-checked with OpenCV on this odd-sized image. Use
// asymmetric logits so that wrong orientation or padding cannot pass unnoticed.
for(const rotated of [false,true])test('Legacy mask RGB and original-coordinate binary pixels, rotated='+rotated,async()=>{
  let count=0
  const result=await legacyMask(image,{async run({rgb}){
    const [,c,h,w]=rgb.dims
    assert.equal(c,3)
    assert.equal(rgb.type,'float32')
    count++
    if(rotated&&count===1)return {box:box(w,h,.25)}
    assert.deepEqual([w,h],rotated?[832,1280]:[1280,832])
    const bytes=Uint8Array.from(rgb.data,x=>Math.round(x*255))
    assert.equal(hash(bytes),rotated?
      'c8d332bcdd68aa627e169f9f2b7174db98bb9e494da153b548603cb78b068985':
      'bba178cf78f04662dc167f88992a62da8d331b89ac49d6a9f63a9e6b14f15d7c')
    const logits={data:Float32Array.from({length:w*h/16},(_,i)=>i%25-14),dims:[h/4,w/4]}
    return {box:box(w,h,rotated?.2:.8),logits}
  }})
  assert.equal(count,rotated?2:1)
  assert.equal(result.rotated,rotated)
  assert.equal(result.score,Math.fround(rotated?.2:.8))
  assert.equal(result.mask.length,width*height)
  assert.equal(hash(result.mask),rotated?
    'e7b17f461fc110afa213b226e7aca6514a1b85f6f03fe21990c5e2a7718b6be6':
    '6ee13263225dc243e1f14359bf7f9da39501038b9b188b22132cabee0f25687c')
})

test('An empty mask retries the rotated view and rejects a score equal to 0.1',async()=>{
  let count=0
  const result=await legacyMask(image,{async run({rgb}){
    const [h,w]=rgb.dims.slice(2)
    const data=new Float32Array(w*h/16).fill(count?1:0)
    return {box:box(w,h,count++?.1:.98),logits:{data,dims:[h/4,w/4]}}
  }})
  assert.equal(count,2)
  assert.deepEqual(result,{mask:new Uint8Array(width*height),score:0,rotated:false})
})
