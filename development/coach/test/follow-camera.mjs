import assert from 'node:assert/strict'
import {run,pause} from '../../test/edge.mjs'
import {loadSix,approveSix} from './face-camera.mjs'
import {scrambled} from './motion.mjs'
import {turn,play} from '../cube.mjs'
import {key,unpack} from '../learner.mjs'
import {viewBasis,mul,transpose,angle} from '../../src/adapters/puzzles/333/review/view-math.js'
import {eyeMap,whiteTop,desk} from '../vision/orientation.mjs'

const rad=Math.PI/180
function reference(yaw,pitch,roll){
  const a=Math.cos(roll*rad),b=Math.sin(roll*rad)
  return mul([a,-b,0,b,a,0,0,0,1],viewBasis('front',pitch,yaw))
}
await run('dist/GodsEye-Coach.html',async page=>{
  page.setDefaultTimeout(9000)
  await page.setViewport({width:1280,height:760})
  // Observe the final shader matrix. No expected state, view or lesson is
  // offered to the browser's camera worker.
  await page.evaluate(()=>{
    window.readMatrix=null
    const proto=WebGL2RenderingContext.prototype
    const native=proto.uniformMatrix3fv
    let first=false
    const view=proto.viewport
    proto.viewport=function(...a){
      first=this.canvas.parentElement?.id==='cube'
      return view.apply(this,a)
    }
    proto.uniformMatrix3fv=function(...a){
      if(first){window.readMatrix=Array.from(a[2]);first=false}
      return native.apply(this,a)
    }
  })
  const snapshot=async label=>page.screenshot({path:'assets/coach/follow-'+label+'.png',fullPage:true})
  const grip=()=>page.$eval('#gripNames',el=>el.dataset.grip||el.textContent)
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).sessions[0],key)
  const matrix=async()=>{const r=await page.evaluate(()=>window.readMatrix);return r?transpose(r):null}
  const check=async(label,r)=>{
    const actual=await matrix()
    const err=actual?angle(actual,r)/rad:null
    console.log(label,await grip(),actual?'error '+err.toFixed(2)+' deg':'Canvas fallback')
    if(actual)assert(err<10,'view mismatch '+JSON.stringify({r,actual}))
  }
  await loadSix(page,scrambled,{cadence:30})
  const config=[147,24,0]
  const show=async(state,angles,move='',amount=0)=>{
    const [yaw,pitch,roll]=angles.map(x=>x*rad)
    await page.evaluate(f=>window.current=f,{state,yaw,pitch,roll,move,amount,s:644})
  }
  await show(scrambled,config)
  await approveSix(page)
  await page.waitForFunction(()=>document.getElementById('trackStatus').textContent==='跟踪中')
  await pause(700)
  await check('D0 eye',mul(desk,reference(...config)))
  await page.click('#d0Exit')
  await page.waitForSelector('#crossLesson[data-phase=guide]')
  await pause(800)
  await snapshot('first')
  const mode=async name=>{
    await page.click('#followMode')
    await page.click('[data-pov="'+name+'"]')
    await pause(250)
  }
  await mode('camera')
  await check('camera',reference(...config))
  await snapshot('camera')
  await page.click('#followMode')
  await snapshot('settings')
  await page.click('#alignEyes')
  await page.waitForSelector('#followChoices[hidden]',{timeout:3500})
  await pause(320)
  await check('calibrated',whiteTop)
  assert.equal(await grip(),'UF')
  const map=eyeMap(reference(...config))
  // Move the fixture continuously for one whole revolution. Measure the
  // final model seen on screen, including capture, filtering and redraw.
  const sweep=await page.evaluate(async()=>{
    const log=[],base=window.current,start=performance.now()
    let input=0
    const video=document.getElementById('live')
    let cb
    const count=()=>{input++;cb=video.requestVideoFrameCallback(count)}
    count()
    await new Promise(done=>{
      function run(t){
        const at=Math.max(0,t-start)
        if(at>=8000){window.current=base;done();return}
        const k=at*Math.PI/4000
        window.current={...base,yaw:base.yaw+k,roll:.16*Math.sin(2*k)}
        log.push([at,window.readMatrix,document.getElementById('followHz').textContent])
        requestAnimationFrame(run)
      }
      requestAnimationFrame(run)
    })
    video.cancelVideoFrameCallback(cb)
    return {input:input-1,log}
  })
  const diffs=sweep.log.filter(row=>row[0]>400&&row[1]).map(([at,raw])=>{
    const k=at*Math.PI/4000
    return angle(transpose(raw),mul(map,reference(147+k/rad,24,.16*Math.sin(2*k)/rad)))/rad
  }).sort((a,b)=>a-b)
  const p=f=>diffs[Math.floor(diffs.length*f)]?.toFixed(2)
  console.log('8s continuous 360', {inputHz:sweep.input/8,modelHz:sweep.log.filter((row,i)=>i%30===0).map(r=>r[2]),
    p50deg:p(.5),p95deg:p(.95),maxDeg:p(.9999)})
  await pause(700)
  assert.equal((await read()).seq,'','continuous rotation must not count as a move')
  await check('after 360',whiteTop)
  for(const angles of [[148,26,33],[145,-18,86],[58,26,122],[45,25,179],config]){
    await show(scrambled,angles)
    await pause(940)
    await check('roll '+angles[2],mul(map,reference(...angles)))
    if(angles[2]===86)await snapshot('flipped')
    assert.equal((await read()).seq,'','only regripping')
  }
  await page.click('#seeTarget')
  assert(await page.$eval('#followBack',b=>!b.hidden))
  await page.click('#followBack')
  await check('resumed',whiteTop)
  await page.click('#crossFace')
  await pause(200)
  await snapshot('hint')
  await page.click('#crossCue')
  await check('after cue',whiteTop)
  await page.setViewport({width:390,height:844})
  await pause(450)
  await snapshot('phone')
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.setViewport({width:1280,height:760})
  await page.click('#crossExit')
  // The green and yellow centre faces both point away from this camera.
  let state=scrambled
  for(const [i,word] of ['F','D',"D'","F'"].entries()){
    for(const fraction of [.25,.5,.75]){
      await show(state,config,word,fraction)
      await pause(105)
    }
    state=turn(state,word)
    await show(state,config)
    await page.waitForFunction((k,n)=>JSON.parse(localStorage.getItem(k)).sessions[0].seq.length>=n,{timeout:3900},key,i+1)
    await pause(450)
    const recorded=unpack((await read()).seq)
    console.log('fixed angle',recorded)
    assert.equal(play(scrambled,recorded),state)
    await check('after turn',whiteTop)
  }
  assert.deepEqual(unpack((await read()).seq),['F','D',"D'","F'"])
  await page.evaluate(()=>window.coverFrame=true)
  await pause(1200)
  assert.equal(await grip(),'朝向暂留')
  await page.evaluate(()=>window.coverFrame=false)
  await pause(900)
  assert.equal(await grip(),'UF')
  await page.click('#camOff')
  assert(!await page.evaluate(()=>mock.active))
  console.log('PASS live orientation, anchor, regrips, behind target, hidden F and D, loss and restore')
})
