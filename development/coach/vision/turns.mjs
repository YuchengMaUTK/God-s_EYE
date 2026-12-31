import {FACES,play} from '../cube.mjs'
import {rectify,scoredViews} from './evidence.mjs'
import {moves,Recovery} from './recovery.mjs'
import {angle} from '../../src/adapters/puzzles/333/review/view-math.js'
export {moves}

// Camera path is causal. The hidden state is the last confirmed cube in fixed
// center colors. No supplied solve, recommended move, final state or timers.
function branch(s,path){
  const state=play(s,path)
  return {state,path,labels:Uint8Array.from(state,c=>FACES.indexOf(c))}
}
const bestFirst=(a,b)=>b.score-a.score
const sharp=p=>Math.max(...p)
function prepare(frame,ref,prev){
  const points=rectify(frame,ref).filter(p=>p.w>=.19&&sharp(p.p)>.425)
  const views=scoredViews(frame,points,prev)
  const cells=points.filter(p=>p.i%9!==4)
  const mass=cells.reduce((a,b)=>a+b.w,0)
  const ceiling=cells.reduce((a,b)=>a+b.w*sharp(b.p),0)
  return {cells,views,mass,ceiling}
}
// Keep every possible orientation through the sticker comparison. Let visible
// non-center stickers override a bad center, without observing a hidden face.
function rank(pool,{cells,views,mass,ceiling}){
  for(const node of pool){
    const labels=node.labels
    node.score=-Infinity
    for(const view of views){
      const ids=view.ids
      let hits=0
      for(let j=0;j<cells.length;j++){
        const pt=cells[j]
        hits+=pt.w*pt.p[labels[ids[pt.i]]]
      }
      const score=hits+.47*view.score
      if(score>node.score){
        node.score=score;node.view=view;node.fraction=hits/mass;node.agreement=hits/ceiling
      }
    }
  }
  return pool.slice().sort(bestFirst)
}
function contrast(node,other,cells){
  let gained=0,lost=0,votes=0,aligned=0
  for(const {i,w,p,d=0} of cells){
    const at=node.view.ids[i]
    const jump=p[node.labels[at]]-p[other.labels[at]]
    if(jump>.42){gained+=w*jump;votes++;if(d<.15&&w>.34)aligned++}
    if(jump<-.42)lost-=w*jump
  }
  return {gain:gained-lost,votes,aligned}
}
const beats=(a,b,by)=>a.score-b.score>by
// An exact match to many moderately confident observations can be stronger
// than a few saturated predictions. Keep the absolute contrast checks too.
function disagrees(node,data){
  if(node.view.good<2)return false
  let reliable=0,wrong=0
  for(const {i,p,w,d=0} of data.cells){
    if(w<.42||d>.14||sharp(p)<.81)continue
    reliable++
    if(p[node.labels[node.view.ids[i]]]<.10)wrong++
  }
  // A partial one-turn explanation after a gap can otherwise be committed
  // and become a false baseline for all subsequent views.
  return wrong>=3&&wrong*8>=reliable
}
const matches=(node,data,threshold)=>!disagrees(node,data)&&(node.fraction>threshold||
  data.mass>=6.4&&node.view.good>=2&&node.fraction>.58&&node.agreement>.965)

// The renderer can follow a regrip even during a turn. Do not expose the
// solver's arbitrary first orientation in a tie (e.g. one solid colour).
function displayRotation(node,data,anchor,previous,t){
  const v=node.view
  if(anchor)return v===anchor?anchor.r:null
  if(v.bad||node.fraction<.69||node.agreement<.84)return null
  if(previous&&t-previous.t<.45&&v.good&&angle(v.r,previous.r)<.55)return v.r
  // Without two known centres require a unique appearance match, independent
  // of the motion prior. The latter might itself come from an ambiguous view.
  const score=view=>{
    let hits=0
    for(const {w,p,i} of data.cells)hits+=w*p[node.labels[view.ids[i]]]
    return hits+(.47*3.9)*view.hit
  }
  const threshold=score(v)-.60
  for(const other of data.views)if(other!==v&&score(other)>threshold)return null
  return v.r
}
export class TurnTracker{
  last=-Infinity
  count=0
  constructor(initial,{reference,prior}={}){
    this.reference=reference
    this.initialView=prior?.r
    this.setState(initial)
  }
  setState(s){
    this.state=s
    this.pool=[branch(s,[]),...moves.map(m=>branch(s,[m]))]
    this.pairs=null
    this.recovery=null
    this.pending=null
    this.since=null
    this.clearAt=new Float64Array(54).fill(-Infinity)
    this.trace=null
    this.fragments=null
  }
  gap(){
    this.recovery=null
    this.prev=null;this.pending=null;this.since=null;this.initialView=null
    this.clearAt.fill(-Infinity);this.trace=null
    this.fragments=null;this.displayed=null
  }
  // A back-layer move can expose only one changing sticker at a time. Require
  // the exact same position to be seen before and after, with the camera
  // orientation anchored. Never decide from a persistent wrong label alone.
  sparse(lead,idle,second,data,t){
    const v=lead.view
    if(lead===idle||lead.fraction<.85||!v.good||v.distance==null||v.distance>.48||
       !beats(lead,second,.34)||!beats(lead,idle,.4))return false
    const direct=new Set()
    let strength=0
    for(const {i,p,w,d=0} of data.cells){
      const j=v.ids[i],next=lead.labels[j],old=idle.labels[j]
      if(next===old||w<.36||d>.15)continue
      if(p[old]>.70)return false
      if(p[next]>.8&&t-this.clearAt[j]<1.1){
        strength+=w*(p[next]-p[old]);direct.add(j)
      }
    }
    if(!direct.size)return false
    let trail=this.trace
    if(!trail||trail.state!==lead.state||t-trail.last>.17){
      this.trace=trail={state:lead.state,first:t,score:0,hits:0,cells:new Set()}
    }
    trail.last=t
    for(const j of direct)trail.cells.add(j)
    trail.hits++;trail.score+=Math.min(1,strength)
    return trail.hits>=4&&trail.score>=2.25&&t-trail.first>=.17&&
      (trail.cells.size>=2||trail.hits>=5&&v.good>=2)
  }
  // The turning face can be on the far side of the cube. When a hand
  // alternately reveals different parts of its border, an individual frame
  // may tie F and F', while the next ties F and F2. Intersect evidence in
  // physical slots, never pixel coordinates. Do not use the lesson prompt.
  borderTurn(data,lead,idle,view,t){
    if(!view||view!==lead.view||view.distance==null||view.distance>.48||
       lead.fraction<.80||disagrees(lead,data)){
      this.fragments=null
      return null
    }
    const current=[]
    for(const {i,w,d=0,p} of data.cells){
      const peak=sharp(p)
      if(w<.36||d>.15||peak<=.8)continue
      const id=view.ids[i],label=p.indexOf(peak)
      current.push({id,label,changed:idle.labels[id]!==label})
    }
    let bank=this.fragments
    if(bank&&current.some(x=>bank.has(x.id)&&bank.get(x.id).label!==x.label)){
      this.fragments=bank=null
    }
    if(lead===idle||!current.some(x=>x.changed))return null
    if(current.some(x=>x.changed&&t-this.clearAt[x.id]>=1.1)){
      this.fragments=null
      return null
    }
    if(!bank)bank=this.fragments=new Map()
    for(const [id,x] of bank)if(t-x.first>.42||t-x.last>.19)bank.delete(id)
    let changes=0
    for(const {id,label,changed} of current){
      const x=bank.get(id)
      if(x){x.n++;x.last=t}
      else bank.set(id,{label,changed,n:1,first:t,last:t})
    }
    for(const x of bank.values()){
      if(x.changed&&x.n>=3&&x.last-x.first>=.14)changes++
    }
    if(changes<2)return null
    // Both changed stickers must be independently confirmed. A single
    // reading can veto a motion but can never break a tie in its favour.
    let choice=null
    for(const node of this.pool){
      let ok=true
      for(const [id,x] of bank)if(x.n>=2&&node.labels[id]!==x.label){ok=false;break}
      if(!ok)continue
      if(choice)return null
      choice=node
    }
    return choice&&choice.view===view&&choice.score>=lead.score-.20&&
      current.every(x=>choice.labels[x.id]===x.label)?choice:null
  }
  read(frame){
    const {t}=frame
    let rotation=null
    const out=(status,actions=[])=>({status,actions,state:this.state,rotation})
    if(!Number.isFinite(t)||t<=this.last)return out('stale')
    if(this.initialView){this.prev={r:this.initialView,t:t-.10};this.initialView=null}
    const interval=t-this.last
    if(Number.isFinite(this.last)&&interval>1.2)this.gap()
    this.last=t
    // Two consecutive good pictures can arrive more than 240 ms apart on
    // a slower device. Distinguish this from a run of intervening bad frames.
    if(this.pending&&t-this.pending.last>Math.max(.24,interval+.025))this.pending=null
    if(!frame.r||!frame.points?.length){
      this.fragments=null
      return out('lost')
    }
    const data=prepare(frame,this.reference,this.prev)
    if(data.mass<2.35||data.cells.length<4)return out('limited')
    const all=rank(this.pool,data),idle=this.pool[0],lead=all[0]
    const anchors=data.views.filter(v=>v.good>=2&&!v.bad)
    const anchor=anchors.length===1?anchors[0]:null
    const expose=node=>{
      rotation=displayRotation(node,data,anchor,this.displayed,t)
      if(rotation)this.displayed={r:rotation,t}
    }
    let chosen=null
    let corroborated=!disagrees(lead,data)&&this.sparse(lead,idle,all[1],data,t)
    if(corroborated)chosen=lead
    if(lead!==idle&&matches(lead,data,.735)&&beats(lead,idle,1.00)&&beats(lead,all[1],.56)){
      const evidence=contrast(lead,idle,data.cells)
      if(evidence.gain>1&&evidence.votes>=2&&data.mass>=3.15)chosen=lead
    }
    if(!chosen&&(lead!==idle||this.fragments)){
      chosen=this.borderTurn(data,lead,idle,anchor,t)
      if(chosen)corroborated=true
    }
    if(!chosen&&matches(idle,data,.72)&&!beats(lead,idle,.46)){
      if(idle.fraction>.8||idle===lead){
        this.prev={r:idle.view.r,t}
        this.since=null
        this.recovery=null
        if(idle===lead&&idle.fraction>.84){
          this.pending=null
          for(const {i,w,p,d=0} of data.cells){
            const j=idle.view.ids[i]
            if(w>.34&&d<.15&&p[idle.labels[j]]>.8)this.clearAt[j]=t
          }
        }
        expose(idle)
        return out('steady')
      }
    }
    this.since??=t
    // A short obstruction may hide one whole move. A two-move catch-up must
    // beat *every* one-move explanation and both constituent turns must matter.
    // Do not manufacture the order of two commuting moves.
    if(!chosen&&t-this.since>=.11&&(lead.fraction<.82||disagrees(lead,data))&&data.mass>=6.4){
      this.pairs??=moves.flatMap(a=>moves.filter(b=>a[0]!==b[0]).map(b=>branch(this.state,[a,b])))
      const [pair,second]=rank(this.pairs,data)
      if(matches(pair,data,.865)&&beats(pair,lead,1.47)&&beats(pair,second,1.04)&&
         pair.path.every(m=>contrast(pair,this.pool[1+moves.indexOf(m)],data.cells).gain>1.42)){
        chosen=pair
      }
    }
    if(!chosen){
      if(lead.fraction>.69&&lead.view.good>0&&lead.view.distance!=null&&lead.view.distance<.55)this.prev={r:lead.view.r,t}
      const elapsed=t-this.since
      this.recovery??=new Recovery()
      const hit=this.recovery.observe(data,t,idle.labels,elapsed>=.6)
      if(hit){
        rotation=hit.view.r;this.displayed={r:rotation,t}
        this.prev={r:hit.view.r,t}
        this.count+=hit.path.length
        this.setState(play(this.state,hit.path))
        return {...out('commit',hit.path),recovered:true}
      }
      expose(lead)
      return {...out(elapsed>1.1?'unsure':'moving'),elapsed,anchored:this.recovery.anchored,seen:this.recovery.count}
    }
    // Check spatial support before updating. Two successive quarters and one
    // half turn are equivalent. Do not wait for a potential second quarter.
    expose(chosen)
    const settled=contrast(chosen,idle,data.cells).aligned>=2
    const prior=this.pending
    if(!prior||prior.state!==chosen.state){
      this.pending={state:chosen.state,first:t,last:t,n:1,settled:0}
    }else{
      prior.last=t;prior.n++
    }
    const pair=chosen.path.length>1,checks=this.pending
    const span=t-checks.first
    if(settled)checks.settled++
    const hold=pair ? .17 : .074
    if(!corroborated&&(checks.n<(pair?3:2)||span<hold||
       (checks.settled<2||!settled)&&span<.23))return out('checking')
    this.prev={r:chosen.view.r,t}
    this.count+=chosen.path.length
    this.setState(chosen.state)
    return out('commit',chosen.path.slice())
  }
}
