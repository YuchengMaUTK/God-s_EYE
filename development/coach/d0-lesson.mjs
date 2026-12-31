import {inverse,list,play} from './cube.mjs'

const full=list("R R' U U' F F' L L' D D' B B' R U2 F' L L' F U2 R'")
const legal=m=>typeof m==='string'&&/^[URFDLB]['2]?$/.test(m)

// Compare rates, not counts. Each pair already covers both directions.
function warmupTargets(stats){
  const ranked=Object.entries(stats?.byMove||{})
    .filter(([m,s])=>legal(m)&&s?.attempts>0)
    .sort(([,a],[,b])=>a.correct/a.attempts-b.correct/b.attempts||
      b.hints/b.attempts-a.hints/a.attempts||b.ms/b.attempts-a.ms/a.attempts)
    .map(([m])=>m)
  const chosen=[]
  for(const m of [...ranked,'R','U']){
    if(chosen.includes(m)||chosen.includes(inverse(m)))continue
    chosen.push(m,inverse(m))
    if(chosen.length===4)break
  }
  return chosen
}

// Undo the actual observations in reverse order. Fold adjacent turns on one
// face so e.g. a quarter already done towards a corrective U2 leaves one U.
function rewind(queue,moves){
  const suffix=['','','2',"'"]
  const count=m=>m[1]==='2'?2:m[1]==="'"?3:1
  for(const actual of moves){
    const m=inverse(actual)
    const next=queue[0]
    if(!next||m[0]!==next[0])queue.unshift(m)
    else{
      const n=(count(m)+count(next))%4
      if(n)queue[0]=m[0]+suffix[n]
      else queue.shift()
    }
  }
}

// Only pass confirmed actions here. Lesson targets never enter the tracker.
// A correction must restore the question's starting state before another try.
export function createLesson(start,stats={},warmup=false){
  const targets=warmup?warmupTargets(stats):full.slice()
  let baseline=start,answered=false
  const lesson={
    start,state:start,targets,index:0,warmup,undo:[],partial:null,
    get done(){return this.index===targets.length},
    get expected(){return this.undo[0]||this.partial||targets[this.index]||null},
    apply(moves,recovered=false){
      if(typeof moves==='string')moves=list(moves)
      if(!Array.isArray(moves)||!moves.every(legal))throw Error('未知的魔方转动')
      if(!moves.length)return {kind:'idle'}
      this.state=play(this.state,moves)
      if(this.done)return {kind:'idle'}
      const target=targets[this.index],m=moves[0]
      const uncertain=recovered||moves.length!==1
      const correcting=this.undo.length>0
      if(!uncertain&&!correcting&&target.endsWith('2')&&!this.partial&&
        m[0]===target[0]&&m!==target){
        this.partial=m
        return {kind:'partial'}
      }
      const correct=!uncertain&&!correcting&&m===this.expected
      const result={kind:correct?'correct':'wrong'}
      if(!uncertain&&!correcting&&!answered){
        result.answer={target,actual:correct?target:m}
        answered=true
      }
      if(correct){
        this.index++
        baseline=this.state
        answered=false
      }else{
        rewind(this.undo,this.partial?[this.partial,...moves]:moves)
        if(this.state===baseline)this.undo.length=0
        if(uncertain)result.kind='uncertain'
        else if(correcting)result.kind=this.undo.length?'undo':'retry'
      }
      this.partial=null
      return result
    }
  }
  return lesson
}
