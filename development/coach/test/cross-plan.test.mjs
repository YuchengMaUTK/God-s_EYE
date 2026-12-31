import test from 'node:test'
import assert from 'node:assert/strict'
import {back,checkState,cubies,home,list,play,progress,turn,slot} from '../cube.mjs'
import {crossIds,crossNext,crossPath,crossReady} from '../cross-plan.mjs'

const words=Array.from('URFDLB',f=>[f,f+"'",f+'2']).flat()
const complete=s=>crossIds.filter((id,i)=>progress(s,0)[i])
const validMoves=path=>assert.ok(path.every(m=>words.includes(m)))
function training(s){
  const keep=complete(s)
  const task=crossNext(s)
  if(keep.length===4){
    assert.equal(task,null)
    return
  }
  assert.ok(crossIds.includes(task.target)&&!keep.includes(task.target))
  assert.deepEqual(task.keep,keep)
  validMoves(task.path)
  const next=play(s,task.path)
  assert.deepEqual(complete(next).sort(),[...keep,task.target].sort())
  assert.equal(play(next,back(task.path)),s)
  return next
}

test('A white sticker alone is not enough; already solved edges require no work',()=>{
  const wrong=turn(home,'U')
  assert.equal(wrong.slice(0,9),'UUUUUUUUU')
  for(const id of crossIds)assert.equal(crossReady(wrong,id),false)
  assert.deepEqual(crossPath(wrong,crossIds),["U'"])
  training(wrong) // intentionally teach just one even when a single U' solves all
  assert.deepEqual(crossPath(wrong,[]),[])
  assert.deepEqual(crossPath(turn(home,'R'),['UF','UB','UL']),[])
  assert.equal(crossNext(turn(home,'D')),null)
  assert.throws(()=>crossPath(home,['FR']))
})

test('The last edge can be flipped in place; the other three must still be correct at the end',()=>{
  const colors=[...home]
  for(const id of ['UF','DR']){
    const [a,b]=slot(id).cells
    ;[colors[a],colors[b]]=[colors[b],colors[a]]
  }
  const s=colors.join('')
  assert.equal(checkState(s),'')
  assert.equal(crossReady(s,'UF'),false)
  assert.equal(crossNext(s).target,'UF')
  training(s)
})

test('A difficult eight-turn cross has a shortest solution at every distance from 0 through 8',()=>{
  const solution=list("F R B' L U2 B' D F2")
  for(let d=0;d<=solution.length;d++){
    const state=play(home,back(solution.slice(solution.length-d)))
    const path=crossPath(state,crossIds)
    assert.equal(path.length,d)
    assert.deepEqual(complete(play(state,path)),crossIds)
    training(state)
  }
})

// Optional full check: set GE_ALL_CROSSES=1. The other eight edges and the
// corners don't change a white edge's motion, so leave those cells anonymous.
if(process.env.GE_ALL_CROSSES==='1')test('Each of the 190,080 oriented white cross arrangements advances exactly one edge',()=>{
  const slots=cubies.filter(piece=>piece.slot.length===2).map(piece=>piece.cells)
  const cells=Array(54).fill('-')
  let count=0,done=0
  function enumerate(k,used){
    if(k===4){
      const s=cells.join(''),task=crossNext(s)
      count++
      if(!task){done++;assert.ok(crossIds.every(id=>crossReady(s,id)));return}
      const {target,keep,path}=task
      assert.ok(path.length>=1&&path.length<=4&&!crossReady(s,target))
      let current=s
      for(const move of path){
        assert.ok(!crossIds.every(id=>crossReady(current,id)))
        current=turn(current,move)
      }
      assert.ok(crossReady(current,target)&&keep.every(id=>crossReady(current,id)))
      assert.equal(crossIds.filter(id=>crossReady(current,id)).length,keep.length+1)
      return
    }
    for(let i=0;i<slots.length;i++){
      if(used&(1<<i))continue
      const [a,b]=slots[i]
      cells[a]='U';cells[b]=crossIds[k][1]
      enumerate(k+1,used|(1<<i))
      cells[b]='U';cells[a]=crossIds[k][1]
      enumerate(k+1,used|(1<<i))
      cells[a]=cells[b]='-'
    }
  }
  enumerate(0,0)
  assert.equal(count,190080)
  assert.equal(done,1)
})

test('Dynamic hints keep the exact goal after exploration, including previously solved edges',()=>{
  let seed=20
  const act=()=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return words[seed%18]
  }
  for(let k=0;k<140;k++){
    const state=play(home,Array.from({length:22},act))
    let s=state
    for(let i=complete(s).length;i<4;i++)s=training(s)
    assert.deepEqual(complete(s),crossIds)
    for(let subset=1;subset<16;subset++){
      const required=crossIds.filter((_,i)=>subset&(1<<i))
      const path=crossPath(state,required)
      assert.ok(path.length<=8)
      validMoves(path)
      const solved=complete(play(state,path))
      assert.ok(required.every(id=>solved.includes(id)))
      assert.equal(path.length===0,required.every(id=>complete(state).includes(id)))
    }
  }
})
