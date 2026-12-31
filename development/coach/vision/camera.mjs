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
      const timer=setTimeout(()=>this.close('相机识别超时，请重新开始。'),item.type==='boot'?45000:9000)
      this.#waiting.set(id,{resolve,reject,timer})
      try{this.#worker.postMessage({...item,id},transfer)}
      catch(err){clearTimeout(timer);this.#waiting.delete(id);reject(err)}
    })
  }
  reset(){return this.#call({type:'reset'})}
  async read(video,t,type='read'){
    const image=await createImageBitmap(video)
    if(!this.#worker){image.close();throw Error('相机已关闭。')}
    return this.#call({type,image,t},[image])
  }
  close(message='相机已关闭。'){
    for(const r of this.#waiting.values()){clearTimeout(r.timer);r.reject(Error(message))}
    this.#waiting.clear();this.#worker?.terminate();this.#worker=null;this.#pending=null
  }
}
export function watch(video,vision,onFrame,onError,hz=18){
  if(hz>=30)return watchLive(video,vision,onFrame,onError,hz)
  // Retain the original six-photo burst and ambiguity-check intervals.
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

// Only after scanning, on the same track. Keep both resolution and the
// current minimum cadence. Some cameras offer 60 fps only at a smaller size.
async function preferFastCamera(video,hz){
  try{
    const track=video.srcObject?.getVideoTracks?.()[0]
    const cap=track?.getCapabilities?.().frameRate?.max
    if(!cap||!track.applyConstraints)return
    const {width,height,frameRate}=track.getSettings()
    const target=Math.min(hz,cap)
    if(!width||!height||!frameRate||target<frameRate+1)return
    await track.applyConstraints({...track.getConstraints(),width:{exact:width},height:{exact:height},
      frameRate:{min:frameRate,ideal:target}})
  }catch{} // The original camera mode remains valid if the driver declines.
}

// Keep listening for frames during inference. An idle worker immediately
// samples the latest available picture, without queuing bitmaps or waiting
// for yet another display refresh after each worker reply.
function watchLive(video,vision,onFrame,onError,hz){
  const rvfc=!!video.requestVideoFrameCallback,period=1/hz
  let id,stopped=false,busy=false,latest=null,due=-Infinity,last=-Infinity,frames=0,revision=0
  const ready=()=>!document.hidden&&!video.paused&&!video.ended&&video.readyState>=2&&video.videoWidth
  function discard(){revision++;latest=null;due=-Infinity}
  function stop(){
    if(stopped)return
    stopped=true
    discard()
    if(rvfc)video.cancelVideoFrameCallback(id)
    else cancelAnimationFrame(id)
    document.removeEventListener('visibilitychange',discard)
    video.removeEventListener('pause',discard)
  }
  async function pump(){
    if(stopped||busy||latest===null||!ready())return
    const t=latest,rev=revision
    latest=null
    busy=true
    try{
      const result=await vision.read(video,t)
      if(!stopped&&rev===revision&&ready())onFrame(result)
    }catch(e){
      if(!stopped){stop();onError(e)}
      return
    }
    busy=false
    if(latest!==null)pump()
  }
  function schedule(){
    id=rvfc?video.requestVideoFrameCallback(arrive):requestAnimationFrame(arrive)
  }
  function arrive(now,info){
    if(stopped)return
    schedule()
    if(!ready()){latest=null;return}
    const t=info?.mediaTime??video.currentTime
    if(!Number.isFinite(t)||t<=last)return
    if(!rvfc){
      // A display refresh doesn't always mean a new camera frame.
      const count=video.getVideoPlaybackQuality?.().totalVideoFrames
      if(count&&count===frames)return
      frames=count
    }
    last=t
    if(latest===null){
      if(t+period*.25<due)return
      due=due+period<t?t+period:due+period
    }
    latest=t
    pump()
  }
  document.addEventListener('visibilitychange',discard)
  video.addEventListener('pause',discard)
  preferFastCamera(video,hz)
  schedule()
  return stop
}
