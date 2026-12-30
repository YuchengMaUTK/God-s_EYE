// At most one recognition request in flight. Never retain a video or queue stale frames.
export class Vision {
  #worker=null
  #seq=0
  #waiting=new Map()
  #pending=null
  async start(){
    if(this.#pending)return this.#pending
    if(!globalThis.Worker||!globalThis.OffscreenCanvas||!globalThis.createImageBitmap)throw Error('相机识别需要新版 Chrome 或 Edge。')
    const {files,worker}=JSON.parse(document.getElementById('visionData').textContent)
    this.legacy=Boolean(files['legacy-colour.onnx']&&files['legacy-seg.onnx'])
    const url=URL.createObjectURL(new Blob([worker],{type:'text/javascript'}))
    try{this.#worker=new Worker(url,{name:'GodsEye live'})}
    finally{URL.revokeObjectURL(url)}
    this.#worker.onmessage=({data:{id,value,error}})=>{
      const r=this.#waiting.get(id)
      if(!r)return
      this.#waiting.delete(id);clearTimeout(r.timer)
      if(error)r.reject(Error(error));else r.resolve(value)
    }
    this.#worker.onerror=()=>this.close('识别程序无法启动。请用最新版 Chrome 或 Edge 重新打开。')
    this.#pending=this.#call({type:'boot',files})
    return this.#pending
  }
  #call(item,transfer=[]){
    if(!this.#worker)return Promise.reject(Error('相机已关闭。'))
    const id=++this.#seq
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>this.close('相机识别超时，请重新开始。'),['boot','colour'].includes(item.type)?45000:9000)
      this.#waiting.set(id,{resolve,reject,timer})
      try{this.#worker.postMessage({...item,id},transfer)}
      catch(err){clearTimeout(timer);this.#waiting.delete(id);reject(err)}
    })
  }
  reset(){return this.#call({type:'reset'})}
  keep(captureId){return this.#call({type:'keep',captureId})}
  readKept({image,grid}){return this.#call({type:'colour',image,grid},[image])}
  recolour(captureId){return this.#call({type:'colour',captureId})}
  async read(video,t,type='read'){
    const image=await createImageBitmap(video)
    if(!this.#worker){image.close();throw Error('相机已关闭。')}
    return this.#call({type:this.legacy&&type==='photo'?'hold':type,image,t},[image])
  }
  close(message='相机已关闭。'){
    for(const r of this.#waiting.values()){clearTimeout(r.timer);r.reject(Error(message))}
    this.#waiting.clear();this.#worker?.terminate();this.#worker=null;this.#pending=null
  }
}
export function watch(video,vision,onFrame,onError,hz=18){
  let last=-1,stopped=false,id=null
  const rvfc=!!video.requestVideoFrameCallback
  const schedule=()=>{
    if(!stopped)id=rvfc?video.requestVideoFrameCallback(read):requestAnimationFrame(read)
  }
  async function read(now,info){
    if(stopped)return
    const t=info?.mediaTime??video.currentTime
    if(document.hidden||video.readyState<2||!video.videoWidth||t-last<1/hz-.006){schedule();return}
    try{
      last=t
      const data=await vision.read(video,t)
      if(!stopped)onFrame(data)
    }catch(e){if(!stopped)onError(e);return}
    schedule()
  }
  schedule()
  return ()=>{stopped=true;if(rvfc)video.cancelVideoFrameCallback(id);else cancelAnimationFrame(id)}
}
