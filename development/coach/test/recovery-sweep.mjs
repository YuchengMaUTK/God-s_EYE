// Reproducible stress exercise, independent of the real-photo benchmark.
// The camera sees only the resulting cube, with a new grip each time. No
// action history or solution is supplied to the reader.
import {TurnTracker,moves} from '../vision/turns.mjs'
import {FACES,play} from '../cube.mjs'
import {frames} from '../vision/evidence.mjs'
let seed=103729
const random=n=>{
  seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5
  return (seed>>>0)%n
}
function path(length){
  const result=[]
  while(result.length<length){
    const m=moves[random(18)]
    if(result.length&&FACES.indexOf(m[0])%3===FACES.indexOf(result.at(-1)[0])%3)continue
    result.push(m)
  }
  return result
}
const clean=process.argv.includes('--clean')
for(const count of [0,1,2,3,4,5]){
  let ok=0,missed=0,wrong=0,extraneous=0
  const times=[]
  for(let j=0;j<50;j++){
    const start=play(Array.from(FACES,f=>f.repeat(9)).join(''),path(18))
    const tracker=new TurnTracker(start),end=play(start,path(count))
    let t=0
    for(let i=0;i<4;i++){
      const view=frames[random(24)],r=view.rows
      const points=[]
      for(let k=0;k<27;k++){
        const centre=k%9===4
        const occluded=random(10)<3
        const confidence=(65+random(33))/100
        if(!clean&&!centre&&occluded)continue
        const peak=clean?.985:confidence
        points.push({i:k,p:Array.from(FACES,c=>c===end[view.ids[k]]?peak:(1-peak)/5),w:.91,d:.03})
      }
      for(let k=0;k<6;k++){
        t+=.16
        const clock=performance.now()
        tracker.read({r,t,points})
        times.push(performance.now()-clock)
      }
    }
    if(tracker.state===end)ok++
    else if(tracker.state===start)missed++
    else wrong++
    if(tracker.count>count)extraneous++
  }
  times.sort((a,b)=>a-b)
  console.log({count,ok,missed,wrong,extraneous,p95ms:+times[Math.floor(.95*times.length)].toFixed(2)})
}
