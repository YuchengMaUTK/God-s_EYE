// Serve the public (no local examples) build to two tabs in an isolated
// browser profile. Exercise the real loopback origin without any API key.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {once} from 'node:events'
import {run} from '../../test/edge.mjs'
import {coachServer} from '../server.mjs'
import {key} from '../learner.mjs'

const build='dist/GodsEye-Coach-standalone.html'
await run(build,async(_,browser)=>{
  const service=coachServer({html:readFileSync(build,'utf8')})
  service.listen(0,'127.0.0.1')
  await once(service,'listening')
  const url='http://127.0.0.1:'+service.address().port+'/#scan'
  const errors=[]
  const launch=async()=>{
    const page=await browser.newPage()
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(12000)
    await page.goto(url)
    await page.waitForSelector('#screenStart',{visible:true})
    return page
  }
  const state=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).sessions[0],key)
  const step=async(page,n)=>{
    const m=await page.$eval('#crossLesson',x=>x.dataset.expected)
    await page.click('#pad [data-move="'+m+'"]')
    await page.waitForFunction((k,n)=>JSON.parse(localStorage.getItem(k)).sessions[0].seq.length===n,{},key,n)
  }
  try{
    const first=await launch()
    await first.select('#scanCourse','1')
    await first.click('#screenStart')
    await first.click('#d0Exit')
    await step(first,1)
    const second=await launch()
    await second.click('#continueLast')
    assert.equal((await state(second)).method,1)
    await step(second,2)
    const before=await state(second)
    await first.waitForSelector('#newerProgress',{visible:true})
    // Force normal saves in the previous window. Neither the button nor
    // the pagehide handler may replace the newer lesson snapshot.
    await first.evaluate(()=>document.querySelector('#practice').click())
    await first.goto('about:blank')
    const after=await state(second)
    assert.equal(after.seq,before.seq)
    assert.deepEqual(after.crossDraft,before.crossDraft)
    assert.equal(await second.$eval('#newerProgress',el=>el.hidden),true)
    await second.reload()
    await second.click('#continueLast')
    assert.equal(await second.$eval('#moveCount',el=>el.textContent),'2 步')
    assert.deepEqual(errors,[])
    console.log('PASS serve clean build, reopen shortcut, continue CFOP and prevent stale saves from the first tab')
  }finally{
    service.closeAllConnections()
    service.close()
  }
})
