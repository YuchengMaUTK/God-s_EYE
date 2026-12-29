// Read the first-turn cut externally. A test label is accessed only after the blind scan.
import {run} from '../../test/edge.mjs'
import {openObserver,recording,benchmark,setVideo} from './harness.mjs'
import {Scanner} from '../vision/scan-state.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {home,list,play} from '../cube.mjs'
import {join} from 'node:path'
const [folder,labels,...ids]=process.argv.slice(2)
if(!ids.length)throw Error('用法 node coach/test/real.mjs 视频目录 参考目录 样本编号 ...')
await run('dist/GodsEye-Coach.html',async page=>{
  console.log(await openObserver(page))
  for(const id of ids){
    await setVideo(page,join(folder,'initial-'+id+'.mp4'))
    const frames=await recording(page,0,30,14)
    const sc=new Scanner()
    let q
    for(const f of frames){q=sc.add(f);if(q.done)break}
    const {scramble}=JSON.parse(readFileSync(join(labels,id+'.json'),'utf8'))
    const start=play(home,list(scramble))
    const wrong=[...q.state].flatMap((v,i)=>v!=='-'&&v!==start[i]?[i]:[])
    console.log(id,q.done,q.seen,q.accepted,'wrong',wrong,'at',sc.last,q.issue,q.note,benchmark(frames))
    writeFileSync('assets/coach/real-'+id+'.json',JSON.stringify({start,frames}))
    if(q.done&&wrong.length)throw Error('错误自动建模 '+id)
  }
})
