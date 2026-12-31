// Drive the real recognizer through a synthetic video stream. Only the fixture
// sees the scramble and the rotations. No tracker events are injected.
import assert from 'node:assert/strict'
import {run,pause} from '../../test/edge.mjs'
import {loadSix,approveSix} from './face-camera.mjs'
import {scrambled} from './motion.mjs'
import {turn,fmt,list} from '../cube.mjs'
import {key,unpack} from '../learner.mjs'

await run('dist/GodsEye-Coach.html',async page=>{
  page.setDefaultTimeout(18000)
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)
  const checkStream=async()=>assert(await page.evaluate(()=>
    window.mock.active&&calls.length===1&&calls[0].audio===false&&
    document.getElementById('live').srcObject===window.mock))
  const show=async(state,yaw=.55)=>{
    await page.evaluate(frame=>{window.current=frame},{state,yaw,pitch:.48,s:665})
  }
  const step=async(index,move)=>page.waitForFunction((n,m)=>{
    const el=document.getElementById('d0')
    return Number(el.dataset.index)===n&&el.dataset.expected===m
  },{},index,move)
  const seen=async move=>page.waitForFunction(m=>
    document.getElementById('justTurned').textContent===m,{},fmt(move))

  await loadSix(page,scrambled)
  await approveSix(page)
  await page.waitForSelector('body.in-d0 #d0',{visible:true})
  await page.waitForFunction(()=>document.getElementById('trackStatus').textContent==='跟踪中')
  await checkStream()
  assert.equal((await read()).sessions.length,0)
  await page.click('#d0Start')
  await step(0,'R')
  await page.setViewport({width:1280,height:720})
  await page.screenshot({path:'assets/coach/d0-live.png'})

  // Looking at the next face and back again is a regrip, not a turn.
  for(const yaw of [2.13,.55]){
    await show(scrambled,yaw)
    await pause(900)
  }
  assert.equal(await page.$eval('#d0',el=>el.dataset.index),'0')
  assert.equal(await page.$eval('#justTurned',el=>el.textContent),'')
  assert.equal((await read()).d0?.byMove?.R,undefined)

  // The prompt asks for R, but the camera sees the opposite direction.
  await show(turn(scrambled,"R'"))
  await seen("R'")
  await step(0,'R')
  assert.equal((await read()).d0.byMove.R.confusions["R'"],1)
  await show(scrambled)
  await seen('R')
  await step(0,'R')
  await show(turn(scrambled,'R'))
  await step(1,"R'")
  await show(scrambled)
  await step(2,'U')
  const stats=(await read()).d0.byMove
  assert.equal(stats.R.attempts,1)
  assert.equal(stats.R.correct,0)
  assert.equal(stats["R'"].correct,1)
  if(process.argv.includes('--full')){
    let state=scrambled,n=2
    for(const m of list("U U' F F' L L' D D' B B' R U2 F' L L' F U2 R'")){
      const next=turn(state,m)
      await page.evaluate(async({state,move,next})=>{
        for(const amount of [.25,.5,.75]){
          window.current={state,move,amount,yaw:.55,pitch:.48,s:665}
          await new Promise(resolve=>setTimeout(resolve,95))
        }
        window.current={state:next,yaw:.55,pitch:.48,s:665}
      },{state,move:m,next})
      n++
      await page.waitForFunction(n=>Number(document.getElementById('d0').dataset.index)===n,{timeout:6000},n)
      console.log('confirmed',n,m)
      state=next
    }
    assert.equal(state,scrambled)
    assert.equal((await read()).d0.completed,1)
    assert.equal(await page.$eval('#d0',el=>el.dataset.mode),'done')
  }

  await page.click('#d0Free')
  await page.waitForSelector('#d0[data-mode="free"]',{visible:true})
  const explored=turn(scrambled,'U')
  await show(explored)
  await seen('U')
  await page.waitForSelector('#moves [data-replay]',{visible:true})
  assert.equal((await read()).d0.explored,1)
  await page.$$eval('#moves [data-replay]',buttons=>buttons.at(-1).click())
  await page.waitForSelector('#d0Replay',{visible:true})
  assert.match(await page.$eval('#d0Replay',el=>el.textContent),/U|回放/)
  assert.equal((await read()).sessions.length,0)
  await page.click('#d0Exit')

  await page.waitForSelector('body:not(.in-d0) [data-source=live] #trackPanel',{visible:true})
  await checkStream()
  const entered=await read()
  assert.equal(entered.sessions.length,1)
  assert.equal(entered.sessions[0].start,explored)
  assert.equal(entered.sessions[0].seq,'')
  await show(turn(explored,"U'"))
  await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).sessions[0].seq.length>0,{},key)
  const after=await read()
  assert.deepEqual(unpack(after.sessions[0].seq),["U'"])
  assert.equal(after.d0.explored,1)
  await page.click('#camOff')
  assert(!await page.evaluate(()=>window.mock.active))
  console.log('PASS six faces → D0 regrip, mistake, correction, '+(process.argv.includes('--full')?20:2)+' answers → explore, replay → live session on one stream')
})
