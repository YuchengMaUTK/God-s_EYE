// Explicit opt-in live test. Only motion/state text reaches OpenAI. No test
// answer, reference sequence, video bytes or profile data is sent upstream.
import {launch} from 'puppeteer-core'
import {readFileSync,existsSync,mkdirSync} from 'node:fs'
import {parseEnv} from 'node:util'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {coachServer} from '../server.mjs'
import {configureNetwork} from '../network-route.mjs'
import {installCamera,scanViews} from './fixture.mjs'
import {setVideo} from './harness.mjs'
import {normalize} from './normalize.mjs'
import {home,play,list,turn,colors,progress,locate,stageOf,tracks} from '../cube.mjs'
import {key as archive,unpack} from '../learner.mjs'

const argv=process.argv.slice(2)
const live=argv.includes('--live'),file=argv.indexOf('--video')
const path=file===-1?null:argv[file+1],reference=file===-1?null:argv[file+2]
if(file!==-1&&(!path||!reference))throw Error('用法 --video 片段.mp4 对照.json')
const executablePath=process.env.CHROME||[
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium',
  'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
].find(existsSync)
const html=readFileSync('dist/GodsEye-Coach-standalone.html','utf8')
const output='assets/coach/'
mkdirSync(output,{recursive:true})
const pause=n=>new Promise(resolve=>setTimeout(resolve,n))
const expectedModel='gpt-6.3-astra'
const maxCalls=path?1:4
let requests=0,metadata=null
const errors=[]
const upstream=async(url,options)=>{
  if(url!=='https://api.openai.com/v1/responses'||++requests>maxCalls)throw Error('Guard')
  const body=JSON.parse(options.body)
  if(body.model!==expectedModel||body.store!==false||body.reasoning.effort!=='medium')throw Error('Settings')
  if(!live)return Response.json({status:'completed',model:expectedModel,output:[
    {type:'message',role:'assistant',content:[{type:'output_text',text:'离线演练，不是实际 API 结果。'}]}],
    usage:{input_tokens:50,output_tokens:30}})
  const response=await fetch(url,options)
  const d=await response.clone().json().catch(()=>({}))
  metadata={http:response.status,model:d.model===expectedModel?expectedModel:'unverified',
    effort:d.reasoning?.effort==='medium'?'medium':'unverified'}
  return response
}
let key='offline-test'
if(live){
  key=process.env.OPENAI_API_KEY||parseEnv(readFileSync('.env.local','utf8')).OPENAI_API_KEY
  if(!key||process.env.NODE_TLS_REJECT_UNAUTHORIZED==='0')throw Error('请检查本机配置和 HTTPS。')
  configureNetwork()
}
const server=coachServer({html,key,send:upstream})
server.listen(0,'127.0.0.1')
await once(server,'listening')
const root='http://127.0.0.1:'+server.address().port
let browser
try{
  const env={...process.env}
  for(const k in env)if(/^OPENAI_/i.test(k))delete env[k]
  browser=await launch({executablePath,env,headless:true,args:[
    '--no-first-run','--no-default-browser-check','--disable-background-networking',
    '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
    '--disable-background-timer-throttling','--disable-renderer-backgrounding']})
  const page=await browser.newPage()
  page.setDefaultTimeout(22000)
  await page.setViewport({width:1420,height:930})
  page.on('pageerror',()=>errors.push('page error'))
  await page.setRequestInterception(true)
  page.on('request',r=>{
    const u=new URL(r.url())
    if(['data:','blob:'].includes(u.protocol)||u.origin===root)r.continue()
    else{errors.push('external browser request');r.abort()}
  })
  const click=q=>page.click(q)
  await page.goto(root)
  async function ask(question,s,steps,id){
    const prev=await page.$$eval('.aiAnswer',a=>a.length)
    const result=page.waitForResponse(r=>r.url()===root+'/api/coach',{timeout:56000})
    const begin=performance.now()
    await page.type('#question',question)
    await click('#compose .send')
    const response=await result
    const ms=Math.round(performance.now()-begin)
    const record=JSON.parse(response.request().postData())
    const content=await response.json()
    if(!response.ok()||!content.answer)throw Error('No AI reply: '+content.error)
    if(content.answer.includes(key)||content.answer.includes('sk-'))throw Error('Unexpected response')
    assert.equal(record.state,s)
    assert.deepEqual(normalize(record.recent),normalize(steps.slice(-6)))
    const stage=tracks[0][stageOf(s)]?.label||'已复原'
    const facts={stage,cross:progress(s,0).filter(Boolean).length,pieces:['UF','UR'].map(id=>{
      const {slot,colors:p}=locate(s,id)
      return [colors(id),slot,colors(p)]
    })}
    console.log(JSON.stringify({id,live,question,ms,...metadata,history:record.history.length,moves:record.recent,
      facts,answer:content.answer,usage:content.usage}))
    if(live)assert.deepEqual(metadata,{http:200,model:expectedModel,effort:'medium'})
    await page.waitForFunction(n=>document.querySelectorAll('.aiAnswer .usageLine').length===n+1,{},prev)
    await page.screenshot({path:output+(live?'astra-':'dry-')+id+'.png'})
  }
  async function loadLog(){
    const session=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).sessions[0],archive)
    return {start:session.start,steps:unpack(session.seq)}
  }
  if(path){
    await setVideo(page,path)
    await page.evaluate(()=>{
      const v=window.input=document.createElement('video')
      v.src=window.cameraFixtureURL;v.muted=true;v.playsInline=true
      navigator.mediaDevices.getUserMedia=async()=>{
        v.playbackRate=.25
        await v.play()
        // Source video tracks turn black on end in Chrome. Keep the last
        // decoded view while the tutor answers, without injecting new moves.
        const scene=document.createElement('canvas')
        scene.width=v.videoWidth;scene.height=v.videoHeight
        const ctx=scene.getContext('2d',{alpha:false})
        const draw=()=>{
          ctx.drawImage(v,0,0)
          if(!v.ended)v.requestVideoFrameCallback(draw)
        }
        draw()
        return scene.captureStream()
      }
    })
    await click('#begin360')
    await page.waitForFunction(()=>input.ended,{timeout:110000})
    await pause(300)
    const {start,steps}=await loadLog()
    const duration=await page.evaluate(()=>input.duration)
    const ref=JSON.parse(readFileSync(reference,'utf8'))
    const expected=ref.event_frames.filter(e=>e[1]<duration).map(e=>e[2])
    assert.equal(start,play(home,list(ref.scramble)))
    assert.deepEqual(normalize(steps),normalize(expected))
    const state=play(start,steps)
    await click('#coachMode')
    await click('#changeMode')
    console.log('verified recording',duration,normalize(steps).join(' '))
    if(argv.includes('--front-check')){
      const candidates=['F',"F'",'F2'].map(m=>{
        const after=turn(state,m),b=locate(after,'UF')
        return {move:m,cross:progress(after,0).filter(Boolean).length,location:b.slot,colors:colors(b.colors)}
      })
      console.log('Local outcomes',JSON.stringify(candidates))
      assert.equal(progress(state,0).filter(Boolean).length,3)
      assert.equal(candidates.filter(q=>q.cross===4).length,1)
      await ask('我想把白绿棱送回家。只考虑 F、F′、F2，哪一个能做到？请说清它从哪里到哪里，另外三条白棱会不会被破坏。',state,steps,'front')
      await click('#prompt')
      await page.waitForSelector('#demoTokens button')
      const suggested=await page.$eval('#demoTokens button',b=>b.textContent.trim().replace('′',"'"))
      assert.equal(suggested,candidates.find(q=>q.cross===4).move)
      console.log('Verified local demonstration',suggested)
      await page.screenshot({path:output+(live?'astra-':'dry-')+'demo.png'})
      await click('#quit')
    }else await ask('我刚才最后一步是什么？白绿棱现在在哪、白色朝哪里？这一步改变了这块的位置吗？为了完成白色十字我应观察什么？',state,steps,'video')
  }else{
    let state=play(home,list('D F'))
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
        },72)
        return stream
      }
    },scanViews(state,88))
    await click('#begin360')
    await page.waitForSelector('[data-source=live] #trackPanel',{visible:true})
    assert.equal((await loadLog()).start,state)
    await page.evaluate(s=>{window.current={state:s}},state)
    await page.waitForFunction(()=>document.getElementById('trackStatus').textContent==='跟踪中')
    await click('#coachMode')
    await click('#changeMode')
    const steps=[]
    const tasks=[
      ['R','我刚转了哪一面、朝哪个方向？白十字现在有几条棱好了？白红棱和白绿棱分别在哪里，白色各朝哪？'],
      ["R'",'再看这一步，和刚才比有进步吗？说说我最后一步、转前转后白十字分别好了几条，以及现在还要观察哪块。'],
      ["F'",'我最新转了什么？白十字完成了吗？现在应该开始练白色角块吗？如果不用，告诉我该看哪里。'],
      ["D'",'最后一步是什么？现在还要继续转吗？请简短说明理由。']
    ]
    for(const [i,[move,q]] of tasks.entries()){
      const next=turn(state,move)
      await page.evaluate(async({state,move,next})=>{
        for(const amount of [.25,.5,.75]){
          window.current={state,move,amount}
          await new Promise(resolve=>setTimeout(resolve,90))
        }
        window.current={state:next}
      },{state,move,next})
      steps.push(move)
      await page.waitForFunction(n=>document.querySelectorAll('#moves .token').length>=n,{timeout:4800},steps.length)
      await pause(300)
      assert.deepEqual((await loadLog()).steps,steps)
      state=next
      if(state===home){await page.waitForSelector('dialog.summary[open]');await click('#quit')}
      await ask(q,state,steps,'step'+(i+1))
    }
    assert.equal(state,home)
  }
  await click('#coachMode')
  await page.waitForSelector('#usageTotal')
  console.log(await page.$eval('#usageTotal b',e=>e.textContent))
  assert.equal(requests,maxCalls)
  assert.deepEqual(errors,[])
}finally{
  if(browser)await browser.close()
  server.close();server.closeAllConnections()
}
