import {home,tracks,progress,stageOf,play,turn,plan,nextPart,slotPath,locate} from './cube.mjs'
import {crossNext,crossPath,crossIds} from './cross-plan.mjs'

// A stage can have several independent questions. Earlier milestones and
// solved slots must be intact at the end, not during every intermediate turn.
export const grouped=(method,stage)=>stage>=(method?2:3)
export const stageDone=(state,method,stage)=>{
  const n=stageOf(state,method)
  return n<0||n>stage
}
export function completed(state,method,stage){
  const bits=progress(state,stage,method)
  return tracks[method][stage].ids.filter((id,i)=>bits[i])
}
export function requirements(state,task){
  const {method,stage,keep,target}=task
  const previous=stage===0||stageDone(state,method,stage-1)
  const now=completed(state,method,stage)
  const intact=previous&&keep.every(id=>now.includes(id))
  const reached=task.group?now.length===tracks[method][stage].ids.length:now.includes(target)
  return {intact,reached,pass:intact&&reached}
}
function throughGoal(state,path,task){
  for(let i=0;i<path.length;i++){
    state=turn(state,path[i])
    if(requirements(state,task).pass)return path.slice(0,i+1)
  }
  throw Error('手序未达到目标，请核对当前阶段')
}
export function courseTask(start,method,stage){
  if(stageOf(start,method)!==stage)return null
  const base={start,method,stage,group:grouped(method,stage)}
  if(stage===0){
    const part=crossNext(start)
    return {...base,...part,focus:[part.target]}
  }
  const part=base.group?plan(start,method):nextPart(start,method,stage)
  const keep=base.group?[]:completed(start,method,stage)
  let focus=part.focus
  if(base.group){
    const meta=tracks[method][stage]
    // Orientation belongs to a physical piece. Track it even if it occupies
    // another slot. Permutation questions compare the side colours too.
    focus=meta.ids.filter(id=>{
      const piece=locate(start,id)
      return meta.i===3||meta.i===4?
        home[piece.cells[piece.colors.indexOf('D')]]!=='D':
        piece.cells.some(i=>home[i]!==start[i])
    })
  }else if(!method)focus=focus.slice(0,1)
  const task={...base,target:focus[0],keep,focus}
  task.path=throughGoal(start,part.moves,task)
  if(method&&base.group){
    const {name,index,setup,finish}=part.parts[0].pattern
    task.pattern={name,index,setup,finish}
  }
  return task
}

// During independent exploration there is no privileged sequence. Hints
// repair the actual state. They must not silently replace a physical cube.
export function hintPath(state,task){
  const {method,stage,keep,target}=task
  if(requirements(state,task).pass)return []
  if(state===task.start)return task.path.slice()
  if(stage===0)return crossPath(state,[...keep,target])
  const path=[]
  let at=state
  function append(moves){at=play(at,moves);path.push(...moves)}
  for(let i=0;i<stage;i++){
    if(stageOf(at,method)!==i)continue
    append(i===0?crossPath(at,crossIds):plan(at,method).moves)
  }
  if(!requirements(at,task).pass){
    if(task.group)append(plan(at,method).moves)
    else for(const id of [...keep,target]){
      if(!completed(at,method,stage).includes(id))append(slotPath(at,method,stage,[id]))
    }
  }
  return throughGoal(state,path,task)
}
