import {Observer} from './observer.mjs'
import {readLegacy} from './legacy-reader.mjs'
const observer=new Observer()
// Eight candidates in FaceBurst plus a possible last frame in flight.
const shutter=new Map()
let expiry
function discard(){
  clearTimeout(expiry)
  for(const f of shutter.values())f.image.close()
  shutter.clear()
}
let chain=Promise.resolve()
onmessage=({data})=>{
  chain=chain.then(async()=>{
    try{
      const {type,id,image,t,files}=data
      let value
      if(type==='boot')value=await observer.start(files)
      else if(type==='reset'){discard();observer.reset()}
      else if(type==='hold'){
        value=await observer.observe(image,t,'photo')
        if(value?.face?.photo){
          value.face.captureId=id
          shutter.set(id,{image,grid:value.face.grid})
          if(shutter.size>9){
            const first=shutter.keys().next().value
            shutter.get(first).image.close()
            shutter.delete(first)
          }
          clearTimeout(expiry)
          expiry=setTimeout(discard,4000)
        }
      }else if(type==='keep'||type==='colour'){
        const shot=image?{image,grid:data.grid}:shutter.get(data.captureId)
        if(!shot)throw Error('拍摄画面已过期，请重拍这一面。')
        shutter.delete(data.captureId)
        discard()
        if(type==='keep')value=shot
        else {
          try{value=await readLegacy(observer.net.compute,shot.image,shot.grid)}
          finally{if(!image)shot.image.close()}
        }
      }else if(['read','face','photo'].includes(type))value=await observer.observe(image,t,type)
      else throw Error('无效的相机任务')
      const pixels=value?.face?.photo?.data
      postMessage({id,value},pixels?[pixels.buffer]:type==='keep'?[value.image]:[])
    }catch(e){postMessage({id:data.id,error:String(e?.message||e)})}
    finally{if(!shutter.has(data.id))data.image?.close()}
  })
}
