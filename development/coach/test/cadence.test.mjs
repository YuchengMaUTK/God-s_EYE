import test from 'node:test'
import assert from 'node:assert/strict'
import {watch} from '../vision/camera.mjs'

// Deterministic camera clock and worker completions. The older 24 Hz live
// setting takes the original sampling path, as do the 12 / 14 Hz scans.
function fixture(t,hz,{fallback=false,track}={}){
  const doc=globalThis.document=Object.assign(new EventTarget(),{hidden:false})
  let next,id=0,count=0,job,error
  const calls=[],received=[]
  function schedule(fn){assert(!next);next=fn;return ++id}
  function cancel(i){assert.equal(i,id);next=null}
  const video=Object.assign(new EventTarget(),{
    readyState:3,videoWidth:1280,paused:false,srcObject:{getVideoTracks:()=>track?[track]:[]},
    getVideoPlaybackQuality:()=>({totalVideoFrames:count})
  })
  if(fallback){
    globalThis.requestAnimationFrame=schedule
    globalThis.cancelAnimationFrame=cancel
  }else{
    video.requestVideoFrameCallback=schedule
    video.cancelVideoFrameCallback=cancel
  }
  const stop=watch(video,{read:(v,time)=>{
    assert.equal(v,video)
    assert.equal(time,v.currentTime)
    assert(!job,'one worker call at a time')
    calls.push(time)
    return new Promise((resolve,reject)=>{job={resolve:()=>resolve(time),reject}})
  }},v=>received.push(v),e=>{error=e},hz)
  t.after(()=>{
    stop()
    delete globalThis.document
    if(fallback){delete globalThis.requestAnimationFrame;delete globalThis.cancelAnimationFrame}
  })
  return {video,doc,calls,received,stop,get error(){return error},get scheduled(){return !!next},
    get pending(){return !!job},
    send(time,duplicate=false){
      if(!duplicate)count++
      video.currentTime=time
      const fn=next;next=null
      fn?.(time*1000,fallback?undefined:{mediaTime:time})
    },
    async finish(err){
      const active=job;job=null
      if(err)active.reject(err)
      else active.resolve()
      await Promise.resolve()
    }}
}

async function rate(t,hz,fps,ms){
  const r=fixture(t,hz)
  let completed=Infinity
  const span=10
  for(let i=0;i<fps*span;i++){
    const now=i*1000/fps
    while(completed<=now){
      await r.finish()
      completed=r.pending?completed+ms:Infinity
    }
    r.send(i/fps)
    if(completed===Infinity&&r.pending)completed=now+ms
  }
  r.stop()
  return r.calls.length/span
}
test('Simulated old and new live rates on the same camera clock',async t=>{
  for(const fps of [24,25,30,60,120]){
    for(const ms of [8,22,39]){
      const old=await rate(t,24,fps,ms),live=await rate(t,60,fps,ms)
      t.diagnostic(fps+' fps, '+ms+' ms/read → '+old+' / '+live+' reads/s (simulation)')
      assert(live>=old)
      assert(live<=Math.min(60,1000/ms)+.1)
      if(ms===8)assert.equal(live,Math.min(60,fps))
      if(ms===8&&fps===30)assert.equal(old,15)
    }
  }
  assert.equal(await rate(t,14,30,8),15)
  assert.equal(await rate(t,12,30,8),10)
})

test('Only the freshest frame is read after a slow inference, no duplicate timestamps',async t=>{
  const r=fixture(t,60)
  for(const at of [0,.033,.066,.099,.132])r.send(at)
  assert.deepEqual(r.calls,[0])
  await r.finish()
  assert.deepEqual(r.calls,[0,.132])
  r.send(.132)
  await r.finish()
  assert.deepEqual(r.received,[0,.132])
  assert(!r.pending)
  r.send(.165)
  r.stop()
  await r.finish()
  assert(!r.scheduled)
  assert.deepEqual(r.received,[0,.132])
})

test('Paused or hidden practice discards in-flight results and unsampled timestamps',async t=>{
  const r=fixture(t,60)
  r.send(0);r.send(.05)
  r.doc.hidden=true;r.doc.dispatchEvent(new Event('visibilitychange'))
  r.send(.1)
  r.doc.hidden=false;r.doc.dispatchEvent(new Event('visibilitychange'))
  r.send(.15)
  await r.finish()
  assert.deepEqual(r.calls,[0,.15])
  r.video.paused=true;r.video.dispatchEvent(new Event('pause'))
  r.send(.2)
  await r.finish()
  assert.deepEqual(r.received,[])
  r.video.paused=false
  r.send(.25)
  await r.finish()
  assert.deepEqual(r.received,[.25])
})

test('Display callback fallback rejects repeat video frames and stops on worker failure',async t=>{
  const r=fixture(t,60,{fallback:true})
  r.send(0)
  await r.finish()
  r.send(.02,true)
  r.send(.04)
  await r.finish(Error('offline'))
  assert.equal(r.error?.message,'offline')
  assert(!r.scheduled)
  assert.deepEqual(r.calls,[0,.04])
})

test('Request a faster supported cadence only for practice, keep size, tolerate driver refusal',async t=>{
  const requests=[]
  const track={
    getCapabilities:()=>({frameRate:{max:90}}),
    getConstraints:()=>({facingMode:{ideal:'environment'}}),
    getSettings:()=>({frameRate:30,width:1280,height:720}),
    async applyConstraints(c){requests.push(c);throw Error('unsupported mode')}
  }
  fixture(t,14,{track}).stop()
  assert.deepEqual(requests,[])
  const r=fixture(t,60,{track})
  r.send(1)
  await r.finish()
  assert.deepEqual(requests,[{width:{exact:1280},height:{exact:720},frameRate:{ideal:60,min:30},facingMode:{ideal:'environment'}}])
  assert.deepEqual(r.received,[1])
  r.stop()
  track.getCapabilities=()=>({frameRate:{max:30}})
  fixture(t,60,{track}).stop()
  assert.equal(requests.length,1)
})
