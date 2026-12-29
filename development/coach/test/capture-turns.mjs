// Cache locally for repeatable scoring without another network pass.
import {run} from '../../test/edge.mjs'
import {capture,openObserver,benchmark,recording,setVideo} from './harness.mjs'
import {sourceRuns} from './motion.mjs'
import {writeFileSync} from 'node:fs'
const video=process.argv.slice(2)
await run('dist/GodsEye-Coach.html',async page=>{
  await openObserver(page)
  const save=(path,frames)=>{
    console.log(path,benchmark(frames))
    writeFileSync('assets/coach/'+path+'.json',JSON.stringify(frames))
  }
  if(!video.length){
    for(const [name,sequence] of Object.entries(sourceRuns())){
      save(name,await capture(page,sequence.views))
    }
  }
  for(const input of video){
    await setVideo(page,input)
    const frames=await recording(page,0,90,Number(process.env.COACH_HZ||60))
    save(input.split(/[\\/]/).pop().replace(/\.mp4$/,''),frames)
  }
})
