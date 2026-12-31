import assert from 'node:assert/strict'
import {run,pause} from '../../test/edge.mjs'
import {key,unpack} from '../learner.mjs'
import {home,turn,play,back,fmt,names,progress} from '../cube.mjs'
import {CrossLesson} from '../cross-lesson.mjs'

await run('dist/GodsEye-Coach.html',async page=>{
  page.setDefaultTimeout(7000)
  const click=s=>page.click(s)
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).sessions[0],key)
  const step=()=>page.$eval('#crossLesson',e=>({...e.dataset}))
  const on=s=>page.$eval(s,e=>!!e.getClientRects().length)
  const text=s=>page.$eval(s,e=>e.textContent)
  const move=async m=>{
    const n=await text('#moveCount')
    await click('#pad [data-move="'+m+'"]')
    await page.waitForFunction(n=>document.getElementById('moveCount').textContent!==n,{},n)
    assert(!await on('#crossCue'))
  }
  const snap=async name=>{
    await pause(250)
    await page.screenshot({path:'assets/coach/cross-'+name+'.png',fullPage:true})
  }
  const tick=async ms=>{
    await page.evaluate(delta=>{
      const now=performance.now.bind(performance)
      performance.now=()=>now()+delta
      const raf=window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>raf(t=>fn(t+delta))
    },ms)
    await pause(350)
  }
  await page.goto(page.url()+'#cross')
  await page.reload()
  await page.waitForSelector('#crossLesson',{visible:true})
  await page.setViewport({width:1366,height:768})
  await snap('guide')
  assert(!await on('#pad span'))
  assert(!await on('#prompt'))
  assert(!await on('#crossCue'))
  assert(!await page.$('#pad button.wanted'))
  assert.equal(await text('#crossLetter'),fmt((await step()).expected))
  await click('#crossFace')
  assert.match(await text('#crossCue'),new RegExp(names[(await step()).expected[0]]+'色中心面'))
  await snap('cue')
  await page.setViewport({width:390,height:844})
  await snap('phone')
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.setViewport({width:1366,height:768})
  await click('#crossChat')
  assert(await on('#question'))
  await click('#crossReturn')
  const wrong=(await step()).expected[0]==='R'?'U':'R'
  await move(wrong)
  assert.equal((await step()).expected,wrong+"'")
  await click('#practice')
  await page.reload()
  await click('#profileEntry')
  await click('#resume')
  assert.equal((await step()).expected,wrong+"'")
  await move(wrong+"'")
  const start=(await read()).start
  let s=start,n=0
  while(await on('#crossLesson')){
    n++
    assert(n<=4)
    const initial=s,path=[],inverse=[]
    for(const [phase,list] of [['guide',path],['rewind',inverse]]){
      while((await step()).phase===phase){
        const {expected:m}=await step()
        assert(m&&list.length<10)
        list.push(m)
        await move(m)
        s=turn(s,m)
      }
    }
    assert.deepEqual(inverse,back(path))
    assert.equal(initial,s)
    assert.equal((await step()).phase,'explore')
    assert.equal((await step()).expected,'')
    assert(!await on('#crossLetter'))
    if(n===1){
      await tick(60000)
      assert(await on('#crossOffer'))
      await snap('offer')
      await tick(5000)
      assert(!await on('#crossOffer'))
      await tick(60000)
      assert(await on('#crossOffer'))
      await click('#crossOffer [data-help=one]')
      assert(!await on('#crossOffer'))
      assert((await step()).expected)
    }
    if(n===2){
      await click('#crossHelp [data-help=full]')
      assert((await step()).expected)
      await click('#crossCancel')
      assert.equal((await step()).expected,'')
    }
    for(const m of path){await move(m);s=turn(s,m)}
    const r=await read()
    assert.equal(play(r.start,unpack(r.seq)),s)
  }
  assert.equal(n,4)
  assert(progress(s,0).every(Boolean))
  const r=await read()
  assert.equal(r.cross.tasks,4)
  assert.equal(r.cross.independent,2)
  assert.equal(r.cross.hints,2)
  assert.equal(r.cross.faces,1)
  assert.equal(r.crossDraft,undefined)
  assert.equal(Object.keys(r.cross.mistakes).length,1)
  await snap('summary')
  assert(await on('.crossSummary .crossReport'))
  await click('#crossProfile')
  assert(await on('.crossReview .crossReport'))
  await snap('profile')
  await click('#quit')
  assert(await on('#crossLesson'))
  assert.equal((await step()).stage,'1')
  assert.equal((await step()).phase,'guide')
  assert.equal(await text('#stageName'),'底层角块')
  assert.equal((await read()).crossDraft.stage,1)
  assert(!await on('#prompt'))
  console.log('PASS guide / optional centre / wrong turn / resume / rewind / timed reminder / independent / stage summary / profile',r.cross)

  // With only one edge left, even six solved faces on the first pass
  // must lead to a physical rewind and a second, independent attempt.
  const last=new CrossLesson(turn(home,'F2'))
  const fixture=await page.evaluateOnNewDocument(({key,start,draft})=>{
    const data=JSON.parse(localStorage.getItem(key))
    data.sessions[0].closed=true
    data.sessions.unshift({start,method:0,label:'测试最后一条',at:Date.now(),seq:'',time:0,hints:0,
      assists:0,p:0,spent:{},byStep:{},byHelp:{},done:false,crossDraft:draft})
    localStorage.setItem(key,JSON.stringify(data))
  },{key,start:last.state,draft:last.snapshot()})
  await page.reload()
  await page.removeScriptToEvaluateOnNewDocument(fixture.identifier)
  await click('#profileEntry')
  await click('#resume')
  assert(await on('#crossLesson'))
  await move('F')
  assert.equal((await step()).expected,'F')
  await move('F')
  assert.equal((await step()).phase,'rewind')
  assert(!(await read()).done)
  await page.reload()
  await click('#profileEntry')
  assert.match(await text('#resume'),/白色十字 · 回退/)
  await click('#resume')
  await move('F2')
  assert.equal((await step()).phase,'explore')
  await move('F2')
  assert((await read()).done)
  assert.equal((await read()).cross.independent,1)
  assert(await on('.crossSummary .crossReport'))
  console.log('PASS solved halfway, reload during rewind and independent final solve')
})
