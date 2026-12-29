import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {Scanner} from '../vision/scan-state.mjs'
import {TurnTracker} from '../vision/turns.mjs'
import {sourceRuns,scrambled} from './motion.mjs'
import {normalizeEvents} from './normalize.mjs'

export function replay(frames){
  const scan=new Scanner()
  let tracker,start,ready
  const log=[],times=[]
  for(const f of frames){
    if(!tracker){
      const status=scan.add(f)
      if(!status.done)continue
      start=status.state;ready=f.t
      tracker=new TurnTracker(start,{reference:scan.reference,prior:scan.prev})
      continue
    }
    const before=performance.now()
    const q=tracker.read(f)
    times.push(performance.now()-before)
    for(const move of q.actions)log.push({t:f.t,move,state:q.state})
  }
  times.sort((a,b)=>a-b)
  return {start,ready,log,end:tracker?.state,avg:times.reduce((a,b)=>a+b,0)/times.length,p95:times[Math.floor(.95*times.length)]}
}
if(process.argv[1]?.endsWith('turns-replay.mjs')){
  const runs=sourceRuns()
  for(const [name,run] of Object.entries(runs)){
    const frames=JSON.parse(readFileSync('assets/coach/'+name+'.json'))
    const r=replay(frames),test=normalizeEvents(run.events),actual=normalizeEvents(r.log)
    const expected=test.map(e=>e.move),detected=actual.map(e=>e.move)
    const lag=actual.map((e,i)=>Math.round(1000*(e.t-test[i]?.t)))
    console.log(name,'scanned',r.start===scrambled,'finished',r.end===run.end,'ms',r.avg.toFixed(2),r.p95.toFixed(2))
    console.log('expected',expected.join(' '),'observed',detected.join(' '),'lag',lag.join(' '))
    if(r.end!==run.end||detected.join(' ')!==expected.join(' ')){
      console.log('observed at',r.log.map(e=>e.t.toFixed(2)+e.move).join(' '))
      console.log('expected at',run.events.map(e=>e.t.toFixed(2)+e.move).join(' '))
      process.exitCode=1
    }
    assert.equal(r.start,scrambled)
  }
}
