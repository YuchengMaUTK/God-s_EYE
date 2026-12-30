// Full browser and loopback service, with the upstream HTTP transport replaced.
// This test does not load .env files or send data to the internet.
import {launch} from 'puppeteer-core'
import {readFileSync,existsSync} from 'node:fs'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {coachServer} from '../server.mjs'
import {installCamera,scanViews} from './fixture.mjs'
import {scrambled} from './motion.mjs'
import {turn,FACES,colors} from '../cube.mjs'
import {key as archive} from '../learner.mjs'
const executablePath=process.env.CHROME||[
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium',
  'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
].find(existsSync)
const html=readFileSync('dist/GodsEye-Coach-standalone.html','utf8')
const records=[],network=[],errors=[]
let cancelled=false
async function send(url,options){
  records.push(JSON.parse(options.body))
  if(records.length===2)return new Promise((ok,reject)=>{
    options.signal.addEventListener('abort',()=>{cancelled=true;reject(Error('obsolete'))},{once:true})
  })
  if(records.length===3)return new Response('internal message',{status:429})
  return Response.json({status:'completed',model:'gpt-6.3-astra',usage:{input_tokens:506,output_tokens:78,
    input_tokens_details:{cached_tokens:0},output_tokens_details:{reasoning_tokens:12}},
    output:[{type:'message',role:'assistant',
    content:[{type:'output_text',text:'**离线接口测试** <img src=x> 按白顶绿前观察。'}]}]})
}
const server=coachServer({html,send,key:'loopback-fixture-only'})
const local=coachServer({html})
for(const s of [server,local]){
  s.listen(0,'127.0.0.1')
  await once(s,'listening')
}
const root=s=>'http://127.0.0.1:'+s.address().port
let browser
try{
  browser=await launch({executablePath,headless:true,args:[
    '--no-first-run','--no-default-browser-check','--disable-background-networking',
    '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
    '--disable-background-timer-throttling','--disable-renderer-backgrounding']})
  const page=await browser.newPage()
  await page.setViewport({width:1420,height:930})
  page.setDefaultTimeout(16000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.setRequestInterception(true)
  page.on('request',r=>{
    const u=new URL(r.url())
    if(['data:','blob:'].includes(u.protocol)||[root(server),root(local)].includes(u.origin))r.continue()
    else{network.push(u.origin);r.abort()}
  })
  const click=selector=>page.click(selector)
  const ask=async s=>{
    await page.type('#question',s)
    await click('#compose .send')
  }
  await page.goto(root(local))
  await click('#quit')
  await click('#coachMode')
  assert.equal(await page.$('#changeMode'),null)
  await click('#stayLocal')
  await ask('我该看哪里？')
  assert.equal(await page.$$eval('.bubble.user',a=>a.length),1)
  await page.goto(root(server))
  await page.evaluate(installCamera)
  await page.evaluate(items=>{
    window.current=items[0]
    navigator.mediaDevices.getUserMedia=async()=>{
      feed.draw(current)
      const stream=feed.raw.captureStream(25)
      let i=0
      const id=setInterval(()=>{
        if(!stream.active){clearInterval(id);return}
        const b=document.getElementById('frameBadge')
        if(b&&!b.textContent.includes('加载'))current=items[Math.min(items.length-1,i++)]
        feed.draw(current)
      },74)
      return stream
    }
  },scanViews(scrambled,88))
  await click('#begin360')
  await page.waitForSelector('[data-source=live] #trackPanel',{visible:true,timeout:21000})
  assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).sessions[0].start,archive),scrambled)
  await page.evaluate(s=>{window.current={state:s}},scrambled)
  await page.waitForFunction(()=>document.getElementById('trackStatus').textContent==='跟踪中')
  await ask('哪个是棱块？')
  assert.equal(records.length,0)
  await click('#coachMode')
  await click('#changeMode')
  await ask('我该先看哪里？')
  await page.waitForSelector('.aiAnswer')
  assert.equal(records.length,1)
  const context=JSON.parse(records[0].input.at(-2).content.split('\n')[1])
  assert.equal(Object.values(context.六面贴纸).join(''),colors(scrambled))
  assert(context.当前关注.length>0)
  assert.equal(await page.$('.aiAnswer img'),null)
  assert.equal(await page.$eval('.aiAnswer strong',e=>e.textContent),'离线接口测试')
  assert.match(await page.$eval('.aiAnswer .usageLine summary',e=>e.textContent),/584 tokens · 约 \$0\.0072/)
  await click('.aiAnswer .usageLine summary')
  await page.waitForSelector('.aiAnswer .usageLine[open] div',{visible:true})
  assert.match(await page.$eval('.aiAnswer .usageLine div',e=>e.textContent),/输入 506.*输出 78，其中推理 12/)
  assert.match(await page.$eval('.aiAnswer',e=>e.textContent),/<img src=x>/)
  assert.equal(records[0].input.length,2)
  assert(!JSON.stringify(records[0]).includes('哪个是棱块'))
  await ask('你能再解释一下吗？')
  await page.waitForSelector('.thinking')
  await new Promise(r=>setTimeout(r,260))
  assert.equal(records[1].input.length,4)
  await page.evaluate(s=>{window.current={state:s}},turn(scrambled,'R'))
  await page.waitForFunction(()=>document.getElementById('messages').textContent.includes('上个问题已取消'))
  assert.equal(await page.$$eval('#moves .token',a=>a.length),1)
  await click('#camOff')
  await ask('我上一步是什么？')
  await page.waitForFunction(()=>document.getElementById('messages').textContent.includes('由本地教练回答'))
  assert.equal(cancelled,true)
  assert.deepEqual(JSON.parse(records.at(-1).input.at(-2).content.split('\n')[1]).最近转动,['R'])
  assert.equal(await page.$eval('#messages',e=>e.textContent.includes('internal message')),false)
  assert(!await page.evaluate(k=>localStorage.getItem(k).includes('我该先看哪里'),archive))
  await click('[data-action=chatReset]')
  await ask('白色十字怎么做？')
  await page.waitForSelector('.aiAnswer')
  assert.equal(records.at(-1).input.length,2)
  await page.setViewport({width:390,height:844})
  await click('#coachMode')
  assert.match(await page.$eval('#usageTotal',e=>e.textContent),/2 次 · 1168 tokens · 约 \$0\.0143/)
  await click('#changeMode')
  await ask('我该怎么做？')
  assert.equal(records.length,4)
  assert.equal(await page.$eval('body',e=>e.scrollWidth<=innerWidth+1),true)
  await page.reload()
  await page.waitForSelector('#coachMode')
  assert.equal(await page.$eval('#coachMode',e=>e.textContent),'开启 AI')
  await page.evaluate(()=>document.getElementById('coachMode').click())
  assert.equal(await page.$('#usageTotal'),null)
  assert.equal(records.length,4)
  assert.deepEqual(network,[])
  assert.deepEqual(errors,[])
  console.log('PASS no-key/offline, opt-in, webcam scan to AI context, follow-up, state change abort, fallback, new thread, mobile, no external network')
}finally{
  if(browser)await browser.close()
  for(const s of [server,local]){s.close();s.closeAllConnections()}
}
