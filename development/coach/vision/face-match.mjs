// Only used after the six individually approved faces give multiple legal
// cubes. A single face or the absence of contradicting evidence cannot win.
import {FACES} from '../cube.mjs'
import {rectify,scoredViews} from './evidence.mjs'
export function supportedState(frame,candidates,reference){
  if(!frame.r||!frame.points?.length||candidates.length<2)return null
  const points=rectify(frame,reference)
  const anchored=scoredViews(frame,points).filter(v=>v.good>=2&&!v.bad)
  if(anchored.length!==1)return null
  const ids=anchored[0].ids
  const cells=points.filter(p=>p.w>=.38&&p.i%9!==4&&Math.max(...p.p)>.72)
  if(cells.length<6)return null
  const confidence=(s,p)=>p.p[FACES.indexOf(s[ids[p.i]])]
  const score=s=>cells.reduce((a,p)=>a+p.w*confidence(s,p),0)
  const sorted=candidates.map(state=>({state,score:score(state)})).sort((a,b)=>b.score-a.score)
  const top=sorted[0]
  if(top.score<cells.reduce((s,p)=>s+p.w,0)*.85)return null
  if(sorted.slice(1).some(other=>top.score-other.score<1.05||
    cells.filter(p=>confidence(top.state,p)-confidence(other.state,p)>.64).length<2))return null
  return top.state
}
