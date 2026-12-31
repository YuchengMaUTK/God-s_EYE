import {Observer} from './observer.mjs'
const observer=new Observer()
let chain=Promise.resolve()
onmessage=({data})=>{
  chain=chain.then(async()=>{
    try{
      const {type,id,image,t,files}=data
      let value
      if(type==='boot')value=await observer.start(files)
      else if(type==='reset')observer.reset(true)
      else if(['read','face','photo'].includes(type))value=await observer.observe(image,t,type)
      else throw Error('无效的相机任务')
      const pixels=value?.face?.photo?.data
      postMessage({id,value},pixels?[pixels.buffer]:[])
    }catch(e){postMessage({id:data.id,error:String(e?.message||e)})}
    finally{data.image?.close()}
  })
}
