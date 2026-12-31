import test from 'node:test'
import assert from 'node:assert/strict'
import {FACES,home,list,play,turn} from '../cube.mjs'
import {createLesson} from '../d0-lesson.mjs'
import {frames} from '../vision/evidence.mjs'
import {TurnTracker} from '../vision/turns.mjs'

const start=play(home,list("D2 R' U F2 L' F' R U B2 R U D B U2 F2 D'"))
const path=list("R R' U U' F F' L L' D D' B B' R U2 F' L L' F U2 R'")

test('The twenty prompts and their scoring return an arbitrary scan to its starting state',()=>{
  for(const state of [home,start]){
    const lesson=createLesson(state)
    assert.deepEqual(lesson.targets,path)
    for(const [i,target] of path.entries()){
      assert.equal(lesson.index,i)
      assert.equal(lesson.expected,target)
      assert.deepEqual(lesson.apply([target]),{kind:'correct',answer:{target,actual:target}})
      assert.equal(lesson.state,play(state,path.slice(0,i+1)))
    }
    assert.ok(lesson.done)
    assert.equal(lesson.expected,null)
    assert.equal(lesson.state,state)
    assert.deepEqual(lesson.apply(['L']),{kind:'idle'})
    assert.equal(lesson.state,turn(state,'L'))
  }
})

test('Warmup selects distinct pairs by error rate, then hint rate and response time',()=>{
  const byMove={
    L:{attempts:20,correct:18,hints:18,ms:90000},
    B:{attempts:2,correct:0,hints:1,ms:900},
    "B'":{attempts:2,correct:0,hints:0,ms:500},
    R:{attempts:2,correct:1,hints:0,ms:8000},
    U2:{attempts:6,correct:3,hints:3,ms:16000},
    D:{attempts:2,correct:1,hints:1,ms:4000}
  }
  const lesson=createLesson(start,{byMove},true)
  assert.deepEqual(lesson.targets,list("B B' U2 U2"))
  for(const m of lesson.targets)lesson.apply([m])
  assert.ok(lesson.done)
  assert.equal(lesson.state,start)
  assert.deepEqual(createLesson(start,{},true).targets,list("R R' U U'"))
})

test('A mistake changes the real cube. Undo errors are corrected before retrying, once per answer',()=>{
  const lesson=createLesson(start)
  assert.deepEqual(lesson.apply(["R'"]),{kind:'wrong',answer:{target:'R',actual:"R'"}})
  assert.equal(lesson.state,turn(start,"R'"))
  assert.equal(lesson.expected,'R')
  assert.deepEqual(lesson.apply(['F']),{kind:'undo'})
  assert.deepEqual(lesson.undo,["F'",'R'])
  assert.deepEqual(lesson.apply(["F'"]),{kind:'undo'})
  assert.deepEqual(lesson.apply(['R']),{kind:'retry'})
  assert.equal(lesson.index,0)
  assert.equal(lesson.state,start)
  assert.deepEqual(lesson.apply(['U2']),{kind:'wrong'})
  assert.deepEqual(lesson.apply(["U'"]),{kind:'undo'})
  assert.equal(lesson.expected,"U'")
  assert.deepEqual(lesson.apply(["U'"]),{kind:'retry'})
  assert.deepEqual(lesson.apply(['R']),{kind:'correct'})
  assert.deepEqual(lesson.apply(["R'"]),{kind:'correct',answer:{target:"R'",actual:"R'"}})
})

function half(){
  const lesson=createLesson(start)
  for(const m of path.slice(0,13))lesson.apply([m])
  return lesson
}
test('Half turns can be two same-direction quarters, in either direction',()=>{
  for(const m of ['U',"U'"]){
    const lesson=half(),before=lesson.state
    assert.deepEqual(lesson.apply([m]),{kind:'partial'})
    assert.equal(lesson.partial,m)
    assert.equal(lesson.expected,m)
    assert.deepEqual(lesson.apply([m]),{kind:'correct',answer:{target:'U2',actual:'U2'}})
    assert.equal(lesson.state,turn(before,'U2'))
    assert.equal(lesson.partial,null)
    assert.equal(lesson.index,14)
  }
})

test('Interrupting or reversing a half turn cannot finish it',()=>{
  const lesson=half(),before=lesson.state
  lesson.apply(['U'])
  assert.equal(lesson.apply(["U'"]).kind,'wrong')
  assert.equal(lesson.expected,'U2')
  assert.equal(lesson.state,before)
  lesson.apply(["U'"])
  assert.deepEqual(lesson.apply(['L']),{kind:'wrong'})
  assert.deepEqual(lesson.undo,["L'",'U'])
  assert.equal(lesson.partial,null)
  for(const m of lesson.undo.slice())lesson.apply([m])
  assert.equal(lesson.state,before)
  assert.deepEqual(lesson.apply(['U2']),{kind:'correct'})
})

test('A guessed or batched action cannot score even if it matches; undo to the last question',()=>{
  const lesson=createLesson(start)
  assert.deepEqual(lesson.apply([]),{kind:'idle'})
  assert.deepEqual(lesson.apply(['R'],true),{kind:'uncertain'})
  assert.equal(lesson.expected,"R'")
  assert.deepEqual(lesson.apply(["R'"]),{kind:'retry'})
  assert.deepEqual(lesson.apply(['R','F']),{kind:'uncertain'})
  assert.deepEqual(lesson.undo,["F'","R'"])
  assert.deepEqual(lesson.apply(["F'","R'"],true),{kind:'uncertain'})
  assert.deepEqual(lesson.undo,[])
  assert.equal(lesson.state,start)
  assert.equal(lesson.index,0)
  assert.deepEqual(lesson.apply(['R']),{kind:'correct',answer:{target:'R',actual:'R'}})
  const split=half(),before=split.state
  split.apply(['U'])
  assert.deepEqual(split.apply(['U'],true),{kind:'uncertain'})
  assert.deepEqual(split.undo,['U2'])
  assert.equal(split.apply(['U2']).kind,'retry')
  assert.equal(split.state,before)
  assert.equal(split.index,13)
})

test('Only independent stable turns from the tracker answer questions across grip changes',()=>{
  const lesson=createLesson(start),tracker=new TurnTracker(start)
  let t=0
  function show(state,view,n=7){
    const {ids,rows:r}=frames[view]
    const points=Array.from({length:27},(_,i)=>({
      i,p:Array.from(FACES,c=>c===state[ids[i]] ? .985 : .003),w:.91,d:0
    }))
    for(let j=0;j<n;j++){
      const q=tracker.read({r,t,points})
      t+=.06
      if(q.status==='commit')lesson.apply(q.actions,q.recovered)
      assert.equal(lesson.state,q.state)
    }
  }
  for(let view=0;view<24;view++)show(start,view)
  show(turn(start,'R'),0,1)
  show(start,0)
  assert.equal(lesson.index,0)
  let s=start
  for(const [i,m] of path.entries()){
    s=turn(s,m)
    show(s,i)
    assert.equal(lesson.index,i+1)
  }
  assert.ok(lesson.done)
  assert.equal(lesson.state,start)
})
