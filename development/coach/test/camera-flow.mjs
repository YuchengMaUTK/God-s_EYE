import {run} from '../../test/edge.mjs'
import {installCamera,scanViews} from './fixture.mjs'
import {home,play,list} from '../cube.mjs'
import assert from 'node:assert/strict'
const start=play(home,list("L2 U B D' R U2 F B L' U F' D2 B R2"))
const cut=process.argv.includes('--standalone')
const html='dist/GodsEye-Coach'+(cut?'-standalone':'')+'.html'
await run(html,async page=>{
  page.setDefaultTimeout(25000)
  if(process.argv.includes('--mobile'))await page.setViewport({width:390,height:844,deviceScaleFactor:1})
  await page.evaluate(installCamera)
  await page.evaluate(items=>{
    window.calls=[]
    navigator.mediaDevices.getUserMedia=async constraints=>{
      calls.push(constraints)
      feed.draw(items[0])
      const stream=feed.raw.captureStream(25)
      window.mock=stream
      let index=0
      const loop=setInterval(()=>{
        if(!stream.active){clearInterval(loop);return}
        const begin=document.getElementById('frameBadge')
        if(begin&&!begin.textContent.includes('加载'))index++
        feed.draw(items[Math.min(items.length-1,index)])
      },85)
      return stream
    }
  },scanViews(start,88))
  const button=selector=>page.click(selector)
  if(!await page.$('#begin360'))await button('.tools [data-action=scan]')
  await button('#begin360')
  await page.waitForFunction(()=>parseInt(document.querySelector('#autoCount')?.textContent)>=19)
  await page.screenshot({path:'assets/scan-ui'+(cut?'-portable':'')+'.png',fullPage:true})
  await page.waitForSelector('[data-source=live]',{visible:true,timeout:18000})
  const actual=await page.evaluate(()=>JSON.parse(localStorage.getItem('GodsEye.coach.preview.1')).sessions[0].start)
  assert.equal(actual,start)
  assert(await page.evaluate(()=>window.mock.active&&calls.length===1&&calls[0].audio===false))
  await button('#camOff')
  assert(!await page.evaluate(()=>window.mock.active))
  await button('.tools [data-action=scan]');await button('#begin360')
  await page.waitForSelector('#autoVideo')
  await button('#quit')
  assert(!await page.evaluate(()=>window.mock.active))
  await button('.tools [data-action=scan]')
  await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('denied','NotAllowedError')}})
  await button('#begin360')
  await page.waitForSelector('#autoError:not([hidden])')
  await button('[data-tab=hand]')
  assert(await page.$('#startMine:enabled'))
  await button('#clearEdit')
  assert(await page.$('#startMine:disabled'))
  await button('#quit')
  console.log('PASS 54/54 from blind camera, no manual face input, permission failure and stopping camera')
})
