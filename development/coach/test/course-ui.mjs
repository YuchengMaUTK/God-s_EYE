// Drive the shipped single-page app via its visible controls. Speed up only
// manual-turn animation frames; no cube state or proposed move is injected.
import assert from 'node:assert/strict'
import {run,pause} from '../../test/edge.mjs'
import {key,unpack,importData,exportData} from '../learner.mjs'
import {home,play,turn,stageOf,back,tracks,fmt} from '../cube.mjs'
await run('dist/GodsEye-Coach.html',async page=>{
  const root=page.url()
  page.setDefaultTimeout(15000)
  const click=s=>page.click(s)
  const text=s=>page.$eval(s,el=>el.textContent)
  const visible=s=>page.$eval(s,el=>!!el.getClientRects().length)
  const store=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)
  const step=()=>page.$eval('#crossLesson',el=>el.hidden?null:{...el.dataset})
  const snap=async(name,fullPage=false)=>{
    await pause(125)
    await page.screenshot({path:'assets/coach/course-'+name+'.png',fullPage})
  }
  const move=m=>page.evaluate(m=>new Promise((ok,fail)=>{
    const counter=document.getElementById('moveCount'),before=counter.textContent
    const watch=new MutationObserver(()=>{
      if(before===counter.textContent)return
      clearTimeout(timer);watch.disconnect()
      ok()
    })
    watch.observe(counter,{childList:true})
    const timer=setTimeout(()=>{watch.disconnect();fail(Error('No turn registered '+m))},5000)
    const pad=Array.from(document.querySelectorAll('#pad button')).find(b=>b.dataset.move===m)
    if(!pad||!pad.getClientRects().length||pad.disabled)throw Error('Unavailable move '+m)
    pad.click()
  }),m)
  const sizes=async(name)=>{
    for(const [width,height] of [[1280,720],[1024,680],[390,844],[320,665],[1440,900]]){
      await page.setViewport({width,height})
      await pause(70)
      const overflow=await page.evaluate(()=>{
        const ids=['crossDock','crossLesson','crossPane','crossPhases','edgeTrack','stepInstruction']
        const bad=ids.filter(id=>{
          const el=document.getElementById(id)
          return el.scrollWidth>el.clientWidth+2
        })
        if(document.documentElement.scrollWidth>innerWidth+1)bad.push('document')
        const lesson=document.getElementById('crossLesson')
        if(innerWidth>=1024&&innerHeight>=720&&lesson.scrollHeight>lesson.clientHeight+2)bad.push('sidebar height')
        return bad
      })
      assert.deepEqual(overflow,[],name+' '+width+' '+overflow)
      if([1280,390].includes(width))await snap(name+'-'+width,true)
    }
  }
  await page.evaluateOnNewDocument(()=>{
    const frame=window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame=fn=>frame(t=>fn(t+650))
  })
  await page.setViewport({width:1440,height:900})
  for(const [method,hash] of [[0,'#cross'],[1,'#cfop']]){
    await page.goto(root+hash);await page.reload()
    assert.equal(+(await step()).method,method)
    await click('#howCoach')
    assert.equal(await page.$$eval('.howSteps li',a=>a.length),3)
    await snap('how-'+method)
    await click('#quit')
    let s,prev=-1,count=0,questions=0
    const passed=[]
    while(await step()){
      const first=await step(),p=+first.stage
      assert(p>prev)
      prev=p
      assert.equal(await text('#stageName'),tracks[method][p].label)
      assert.equal(await page.$eval('#rail [aria-current=step]',b=>Number(b.dataset.stage)),p)
      passed.push(p)
      if(p>=(method?2:3)){
        assert(await visible('#mapFrom svg'))
        assert(await visible('#mapTo svg'))
        await click('#switchMap')
        assert(!await visible('#mapFrom'))
        await click('#switchMap')
      }
      if(method||p===1||p===3)await sizes(method+'-'+p)
      let n=0
      while(await step()){
        assert(++n<=4)
        questions++
        const path=[],undo=[]
        for(const [phase,seq] of [['guide',path],['rewind',undo]]){
          while((await step())?.phase===phase){
            const {expected:m}=await step()
            assert(m&&seq.length<120)
            assert.equal(await text('#crossLetter'),fmt(m))
            assert(!await visible('#crossCue'))
            assert.equal(+((await step()).stage),p)
            seq.push(m)
            await move(m)
            if(!s)s=(await store()).sessions[0].start
            s=turn(s,m);count++
            if(n===1&&seq.length===2&&p===1&&method===1){
              const before=await step()
              await page.reload()
              await click('#profileEntry')
              assert.match(await text('#resume'),/F2L/)
              await click('#resume')
              assert.deepEqual(await step(),before)
            }
          }
        }
        assert.deepEqual(undo,back(path))
        assert.equal((await step()).phase,'explore')
        assert.equal((await step()).expected,'')
        assert.equal(await visible('#crossLetter'),false)
        assert.equal(await visible('#crossHelp'),true)
        if(n===1&&p===1)await snap('explore-'+method)
        for(const m of path){
          await move(m)
          s=turn(s,m);count++
        }
        const r=(await store()).sessions[0]
        assert.equal(play(r.start,unpack(r.seq)),s)
        assert.equal(r.seq.length,count)
        assert.equal(r.done,s===home)
      }
      assert(stageOf(s,method)>p||s===home)
      const r=(await store()).sessions[0],report=p?r.reports[p]:r.cross
      assert.equal(report.tasks,n)
      assert.equal(report.independent,n)
      assert.equal(report.attempts,r.byStep[p]*2/3)
      assert.equal(await visible('#nextLesson'),true)
      assert.equal(await visible('.crossSummary .crossReport'),true)
      if(s===home)assert.match(await text('.summary-hero'),/54 \/ 54/)
      await snap('report-'+method+'-'+p)
      await click('#nextLesson')
    }
    assert.equal(s,home)
    const data=await store(),r=data.sessions[0]
    assert(r.done)
    assert.equal(r.crossDraft,undefined)
    assert.equal(data.sessions.filter(x=>x.done).length,method+1)
    const copy=importData(JSON.parse(JSON.stringify(exportData(data))))
    assert.deepEqual(copy.sessions[0].reports,r.reports)
    await click('#profileEntry')
    await click('#historyTab')
    await click('.session summary')
    assert.equal(await page.$$eval('.session[open] .crossReview',items=>items.length),passed.length)
    await snap('history-'+method)
    await click('#quit')
    console.log('PASS',method?'CFOP':'beginner',passed,questions,'exercises',count,'moves and saved reports')
  }

  // A learner may start with a solved real cube or enter a solved net.
  // A few warm-up turns must not be graded or end the practice early.
  await click('.tools [data-action="scan"]')
  await click('[data-tab="hand"]')
  await click('#startMine')
  await click('#d0Exit')
  assert.match(await text('#prompt'),/先自己打乱/)
  for(const m of ['R',"R'",'F','R']){
    await move(m)
    assert.equal(await step(),null)
    assert.equal((await store()).sessions[0].done,false)
  }
  await page.goto(root+'#scan');await page.reload()
  await click('#continueLast')
  assert.match(await text('#prompt'),/打乱好了/)
  await click('#prompt')
  assert.equal((await step()).phase,'guide')
  assert.equal((await store()).sessions[0].crossDraft.stats.attempts,0)
  console.log('PASS scramble a solved cube, continue preparation and begin only on request')
  await click('#caseEntry')
  for(const [i,num] of [[1,41],[2,57],[3,21]]){
    await click('#caseTabs [data-bank="'+i+'"]')
    assert.equal(await page.$$eval('#caseList button',b=>b.length),num)
    await click('#caseList button')
    assert.equal(await page.$$eval('#caseList button[aria-pressed=true]',b=>b.length),1)
    await snap('cases-'+i)
    await page.setViewport({width:360,height:720})
    assert(await page.$eval('#dialog',d=>d.scrollWidth<=d.clientWidth+1))
    await snap('mobile-cases-'+i)
    await page.setViewport({width:1440,height:900})
    await click('#startCase')
    assert.equal((await step()).stage,String(i))
    assert.equal((await step()).method,'1')
    if(i!==3)await click('#practiceCases')
  }
  await click('#crossExit')
  assert.equal(await visible('#prompt'),true)
  console.log('PASS case picker, isolated drills and return to unguided practice')
  await page.goto(root+'#scan');await page.reload()
  for(const [width,height] of [[390,844],[1280,720]]){
    await page.setViewport({width,height})
    await snap('start-'+width)
    assert(await page.$eval('#dialog',d=>d.scrollWidth<=d.clientWidth+1))
  }
  await page.select('#scanCourse','0')
  await click('#screenStart')
  await click('#d0Exit')
  assert.equal((await step()).method,'0')
  await click('#practice')
  await move((await step()).expected)
  const saved=await step()
  await page.reload()
  await click('#continueLast')
  assert.deepEqual(await step(),saved)
  await click('.tools [data-action="scan"]')
  await page.select('#scanCourse','1')
  await click('#screenStart')
  await click('#d0Exit')
  assert.equal((await step()).method,'1')
  console.log('PASS shortcut entry to either route and resume at the exact next cue')
})
