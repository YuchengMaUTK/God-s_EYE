import {turn,play,back,inverse,checkState} from './cube.mjs'
import {crossIds,crossNext,crossPath,crossReady} from './cross-plan.mjs'

const aligned=s=>crossIds.filter(id=>crossReady(s,id))
const valid=m=>typeof m==='string'&&/^[URFDLB]['2]?$/.test(m)
const untilOffer=60000,offerLength=5000
const stats=initial=>({time:0,initial,tasks:0,independent:0,hints:0,faces:0,exploreTime:0,
  exploreMoves:0,broken:0,loops:0,attempts:0,mistakes:{}})

// Maintain a correction path to the last checkpoint, never roll back the
// learner's actual cube in software. Only simplify turns on the same layer.
function prepend(list,m){
  const head=list[0]
  if(!head||head[0]!==m[0]){list.unshift(m);return}
  const value=x=>x[1]==='2'?2:x[1]==="'"?3:1
  const turns=(value(head)+value(m))%4
  if(!turns)list.shift()
  else list[0]=m[0]+['','','2',"'"][turns]
}
const isHalf=(expected,m)=>expected?.endsWith('2')&&m[0]===expected[0]&&m!==expected

export class CrossLesson{
  constructor(state){
    this.state=state
    this.stats=stats(aligned(state).length)
    this.openTask()
  }
  openTask(){
    const part=crossNext(this.state)
    this.task=part&&{...part,start:this.state}
    this.phase=part?'guide':'done'
    this.assist=''
    this.helped=false
    this.reveal=false
    this.extra=[]
    this.half=''
    this.index=0
    this.recent=[]
    this.nextOffer=untilOffer
    this.route=part?.path||[]
  }
  get expected(){return this.extra[0]||this.half||this.route[this.index]||''}
  get required(){return [...this.task.keep,this.task.target]}
  get offer(){return this.phase==='explore'&&!this.assist&&this.nextOffer<=0}
  advance(ms){
    if(this.phase==='done'||!Number.isFinite(ms)||ms<=0)return
    ms=Math.round(ms)
    this.stats.time+=ms
    if(this.phase!=='explore')return
    this.stats.exploreTime+=ms
    if(!this.assist){
      this.nextOffer-=ms
      if(this.nextOffer<=-offerLength)this.nextOffer=untilOffer
    }
  }
  dismiss(){this.nextOffer=untilOffer}
  showFace(){
    if(!this.expected||this.reveal)return false
    this.stats.faces++
    this.reveal=true
    return true
  }
  assistWith(kind){
    if(this.phase!=='explore'||!['one','full',''].includes(kind)||this.assist===kind)return false
    this.dismiss()
    this.assist=kind
    this.half=''
    this.reveal=false
    this.index=0
    const path=kind?crossPath(this.state,this.required):[]
    this.route=kind==='one'?path.slice(0,1):path
    if(kind){
      this.stats.hints++
      this.helped=true
    }
    return true
  }
  // Only the guide and its inverse have a prescribed answer. Voluntary
  // exploration, alternate solutions and inferred move sequences aren't errors.
  observe(moves,uncertain=false){
    if(!moves.length||this.phase==='done')return 'idle'
    if(!moves.every(valid))throw Error('未知转动')
    const before=this.state
    this.state=play(before,moves)
    this.reveal=false
    const ambiguous=uncertain||moves.length!==1
    if(this.phase==='explore')return this.explore(before,moves,ambiguous)

    const need=this.expected,m=moves[0]
    const correct=m===need,half=isHalf(need,m)
    if(!ambiguous&&!half){
      this.stats.attempts++
      if(!correct){
        const row=this.stats.mistakes[need]??={}
        row[m]=(row[m]||0)+1
      }
    }
    const origin=this.phase==='guide'?this.task.start:play(this.task.start,this.task.path)
    const anchor=play(origin,this.route.slice(0,this.index))
    let to=turn(anchor,this.route[this.index]),next=this.index+1
    if(ambiguous){
      while(this.state!==to&&next<this.route.length)to=turn(to,this.route[next++])
    }
    // The tracker can combine successive turns into a single observation.
    // Only use a confirmed checkpoint, never count an intermediate guess.
    if(this.state===to){
      this.extra=[];this.half=''
      this.index=next
      if(this.index===this.route.length){
        this.index=0
        if(this.phase==='guide'){
          this.phase='rewind'
          this.route=back(this.task.path)
          return 'rewind'
        }
        if(this.state!==this.task.start)throw Error('还没有退回本题的初始状态')
        this.phase='explore'
        this.route=[]
        this.recent=[this.state]
        return 'explore'
      }
      return ambiguous?'aligned':'right'
    }
    if(this.state===anchor){
      this.extra=[];this.half=''
      return 'restored'
    }
    if(!this.extra.length&&!this.half&&half&&!ambiguous){
      this.half=m
      return 'half'
    }
    if(this.half){
      // Before this observation the learner had already turned 90°.
      this.extra.push(inverse(this.half))
      this.half=''
    }
    for(const move of moves)prepend(this.extra,inverse(move))
    return ambiguous?'uncertain':correct||half?'undo':'wrong'
  }
  explore(before,moves,ambiguous){
    const s=this.state,r=this.stats
    if(!ambiguous){
      r.exploreMoves++
      if(this.task.keep.some(id=>crossReady(before,id)&&!crossReady(s,id)))r.broken++
      if(this.recent.includes(s))r.loops++
    }
    this.recent.push(s)
    if(this.recent.length>12)this.recent.shift()
    if(this.required.every(id=>crossReady(s,id))){
      r.tasks++
      if(!this.helped)r.independent++
      this.openTask()
      return this.phase==='done'?'done':'next'
    }
    if(this.assist){
      if(!ambiguous&&isHalf(this.expected,moves[0])){
        this.half=moves[0]
        return 'half'
      }
      this.half=''
      if(this.assist==='one'){
        this.assistWith('')
        return 'continue'
      }
      // Replan from the actual cube instead of demanding an inverse of
      // a perfectly valid alternative the learner chose.
      if(!ambiguous&&moves[0]===this.route[this.index])this.index++
      else{
        this.route=crossPath(s,this.required)
        this.index=0
      }
    }
    if(this.task.keep.some(id=>!crossReady(s,id)))return 'protect'
    return ambiguous?'aligned':'trying'
  }
  // Persist a compact snapshot with the pending local session. No video,
  // history of states, or per-frame model output is copied into it.
  snapshot(){
    if(!this.task)return
    return {start:this.task.start,phase:this.phase,index:this.index,extra:this.extra.slice(),
      half:this.half,stats:this.stats,helped:this.helped,nextOffer:this.nextOffer}
  }
  static resume(state,draft){
    if(!draft||typeof draft.start!=='string'||checkState(draft.start))return null
    const c=new CrossLesson(draft.start)
    if(!c.task||!['guide','rewind','explore'].includes(draft.phase))return null
    const {stats:r,phase,extra,index,half}=draft
    if(!r||!Object.keys(c.stats).every(k=>k==='mistakes'||Number.isSafeInteger(r[k])&&r[k]>=0))return null
    if(!r.mistakes||Object.entries(r.mistakes).some(([m,row])=>!valid(m)||!row||
        Object.entries(row).some(([n,v])=>!valid(n)||!Number.isSafeInteger(v)||v<1)))return null
    c.phase=phase;c.state=state;c.stats=r;c.helped=!!draft.helped
    if(phase==='explore'){
      if(c.required.every(id=>crossReady(state,id)))return null
      c.route=[];c.recent=[state]
      if(Number.isInteger(draft.nextOffer)&&draft.nextOffer>0&&draft.nextOffer<=untilOffer)c.nextOffer=draft.nextOffer
    }else{
      if(phase==='rewind')c.route=back(c.task.path)
      if(!Number.isInteger(index)||index<0||index>=c.route.length||!Array.isArray(extra)||!extra.every(valid))return null
      c.index=index;c.extra=extra.slice()
      if(half&&(!valid(half)||!isHalf(c.route[index],half)||extra.length))return null
      c.half=half||''
      const expected=phase==='rewind'?c.task.start:play(c.task.start,c.task.path)
      const remaining=extra.length?[...extra,...c.route.slice(index)]:[c.expected,...c.route.slice(index+1)]
      if(play(state,remaining)!==expected)return null
    }
    return c
  }
}
