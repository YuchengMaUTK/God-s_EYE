import {makePatches,decodeColour} from './legacy-colour.mjs'
import {legacyMask} from './legacy-mask.mjs'

// Called once per accepted face, after choosing the sharpest usable frame.
// No photograph or large tensor leaves this worker for the legacy pass.
export async function readLegacy(compute,image,grid){
  const session=async key=>compute.open(key,()=>compute.assets.bytes(key+'.onnx'))
  const seg=await session('legacy-seg'),head=await session('legacy-colour')
  const {width,height}=image
  const canvas=new OffscreenCanvas(width,height)
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
  ctx.drawImage(image,0,0)
  const pixels=ctx.getImageData(0,0,width,height)
  canvas.width=canvas.height=1
  const {mask,score,rotated}=await legacyMask(pixels,seg)
  const result={score,rotated}
  for(const mode of ['native','stretch']){
    const {patches,areas}=makePatches(pixels,grid,mask,mode==='stretch')
    const {prob}=await head.run({patches:{type:'float32',dims:[9,4,64,64],data:patches}})
    result[mode]=decodeColour(prob.data,areas)
  }
  return result
}
