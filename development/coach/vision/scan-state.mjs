import {FACES,home,checkState} from '../cube.mjs'
import {Palette,calibrated,describe,rectify,scoredViews,warmPair} from './evidence.mjs'
import {resolve} from './resolve.mjs'
const unknown=()=>({p:[0,0,0,0,0,0],conf:0,best:'-',mass:0,seen:false})
const sum=a=>a.reduce((s,v)=>s+v,0)
function vote(group,palette){
  if(!group.length)return unknown()
  const p=[0,0,0,0,0,0]
  for(const item of group){
    const values=calibrated(item.p,item.rgb,palette)
    for(let i=0;i<6;i++)p[i]+=values[i]*item.w
  }
  const mass=sum(p)
  for(let i=0;i<6;i++)p[i]/=Math.max(.001,mass)
  return {p,mass,...describe(p),seen:mass>=.96&&group.length>=2&&group.at(-1).t-group[0].t>=.042}
}
export class Scanner{
  samples=Array.from({length:54},()=>[])
  palette=new Palette()
  rows=Array.from({length:54},unknown)
  last=-Infinity
  accepted=0
  clashes=0
  stable=0
  changed=false
  add(frame){
    if(!Number.isFinite(frame.t)||frame.t<=this.last||this.done)return this.status()
    this.last=frame.t
    if(!frame.points?.length){this.note='找不到魔方，请靠近镜头并保持清晰';return this.status()}
    const points=rectify(frame,this.reference)
    const views=scoredViews(frame,points,this.prev)
    for(const v of views){
      let mass=0,hit=0
      for(const pt of points){
        if(pt.i%9===4)continue
        const ref=this.rows[v.ids[pt.i]]
        if(!ref.seen||ref.conf<.7)continue
        mass+=pt.w;hit+=pt.w*pt.p[FACES.indexOf(ref.best)]
      }
      v.overlap=mass;v.hitRatio=hit/(mass||1)
      v.score+=Math.max(-3,Math.min(3,.42*(hit*2-mass)))
    }
    views.sort((a,b)=>b.score-a.score)
    const best=views[0],margin=best.score-views[1].score
    const close=best.distance!=null&&best.distance<.64
    const joined=best.overlap>3.25&&best.hitRatio>.77
    const anchored=best.good>=2||best.good>=1&&(close||joined)||close&&joined
    if(!anchored||margin<.46||best.bad&&!joined){
      this.note='请同时露出两个相邻面的中心，慢一点转'
      return this.status()
    }
    if(best.overlap>3.7&&best.hitRatio<.55){
      if(++this.clashes>=4)this.changed=true
      this.note='画面和已采集的颜色有冲突，请检查是否拧动了单层'
      return this.status()
    }
    this.clashes=0
    this.prev={r:best.r,t:frame.t}
    this.accepted++
    this.note=''
    const mapped=[]
    for(const pt of frame.points){
      if(pt.w<.22)continue
      const id=best.ids[pt.i]
      if(id%9===4)this.palette.include(pt,Math.floor(id/9))
      const a=this.samples[id]
      if(a.length&&frame.t-a.at(-1).t<.039)continue
      a.push({...pt,t:frame.t})
      if(a.length>30)a.shift()
      mapped.push({id,x:pt.x,y:pt.y})
    }
    this.mapped=mapped
    const palette=this.palette.refs
    palette.warm=warmPair(this.samples)
    this.reference=palette
    this.rows=this.samples.map((g,i)=>{
      // For a center, count votes agreeing with the geometrically oriented face.
      // An occluded logo may look like a sticker of an unrelated color.
      if(i%9===4){
        const c=(i-4)/9
        return vote(g.filter(v=>calibrated(v.p,v.rgb,palette)[c]>.58),palette)
      }
      return vote(g,palette)
    })
    const full=this.rows.every(r=>r.seen)
    const solution=full?resolve(this.rows):null
    if(solution&&!this.changed){
      if(this.stable&&this.candidate===solution.state)this.stable++
      else{this.candidate=solution.state;this.stable=1;this.since=frame.t}
      if(this.stable>=3&&frame.t-this.since>=.10)this.done=solution
    }else this.stable=0
    return this.status()
  }
  status(){
    const pieces=this.rows.map((r,j)=>r.seen&&r.conf>.59&&(j%9!==4||r.best===home[j])?r.best:'-')
    const state=this.done?.state||pieces.join('')
    const counts=Array.from(FACES,(_,i)=>state.slice(9*i,9*i+9).replaceAll('-','').length)
    const seen=sum(counts),issue=seen===54?checkState(state):''
    const target=counts.indexOf(Math.min(...counts))
    return {state,seen,counts,accepted:this.accepted,done:!!this.done,corrected:this.done?.changes||0,
      target:FACES[target],issue,note:this.note||'',changed:this.changed,verifying:this.stable>0}
  }
}
