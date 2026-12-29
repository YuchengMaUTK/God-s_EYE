import {run} from '../../test/edge.mjs'
import {scanViews} from './fixture.mjs'
import {capture,openObserver,recording,benchmark} from './harness.mjs'
import {play,list,home} from '../cube.mjs'
import {Scanner} from '../vision/scan-state.mjs'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
const examples=["R2 F L U B2 R' U2 D L2 B D' R U' F' L2","B' D2 U F2 D R U' D' B' R U F D' L2","L D' B' U2 F2 R2 B2 L' F2 B2 R'","U D2 F L' R B2 L2 F' D2","F B' U' L' F2 U2 R D2 B U' R L","B2 R F' L U' B' R' L D R' F2 B' U2","F' R2 D' B2 L U' D B B L F B'"]
function testRun(frames,expected){
  const scanner=new Scanner()
  let q,finish
  for(const f of frames){
    q=scanner.add(f)
    if(q.done){finish=f.t;break}
  }
  const wrong=[...q.state].flatMap((c,i)=>c!=='-'&&c!==expected[i]?[i]:[])
  return {seen:q.seen,done:q.done,accepted:q.accepted,wrong,finish,issue:q.issue,note:q.note,corrected:q.corrected}
}
await run('dist/GodsEye-Coach.html',async page=>{
  console.log('ONNX camera',await openObserver(page))
  const all=[],results=[]
  for(const [i,seq] of [...examples,''].entries()){
    const start=play(home,list(seq)),views=scanViews(start,78).map((e,k)=>({...e,
      yaw:(i%2?-1:1)*(e.yaw+i*.68),s:520+(i%5)*57,x:296+i*8+17*Math.cos(k*.1),
      pitch:i===6?.01:i%2?-e.pitch:e.pitch,light:i===3?.8:1,occlude:i===4&&k%8<4}))
    const data=await capture(page,views)
    const row=testRun(data,start)
    all.push(...data)
    console.log(i===6?'no poles':i===7?'solved':'scramble '+i,row)
    results.push(row)
    if(i!==6&&!row.done||row.wrong.length)writeFileSync('assets/check-'+i+'.json',JSON.stringify({start,frames:data}))
  }
  console.log('scan summary',benchmark(all))
  if(existsSync('assets/coach/events.json')){
    const ref=JSON.parse(readFileSync('assets/coach/events.json'))
    const data=await recording(page,0,ref.events[0][0]-.20,13)
    writeFileSync('assets/real-scan.json',JSON.stringify({start:ref.start,frames:data}))
    console.log('prior to first real turn',testRun(data,ref.start),benchmark(data))
  }
  assert(!results[6].done,'a horizontal spin does not reveal the poles')
  assert(results.every(q=>!q.done||q.wrong.length===0))
  assert.equal(results.filter(q=>q.done).length,7)
})
