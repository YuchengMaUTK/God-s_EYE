import test from 'node:test'
import assert from 'node:assert/strict'
import {back,home,inverse,list,play,progress,turn} from '../cube.mjs'
import {CrossLesson} from '../cross-lesson.mjs'
import {crossReady} from '../cross-plan.mjs'

const start=scramble=>new CrossLesson(play(home,list(scramble)))
const count=lesson=>progress(lesson.state,0).filter(Boolean).length
const save=lesson=>JSON.parse(JSON.stringify(lesson.snapshot()))

function explore(lesson){
  const {start,path}=lesson.task
  assert.equal(lesson.phase,'guide')
  for(const m of path){
    assert.equal(lesson.expected,m)
    lesson.observe([m])
  }
  assert.equal(lesson.phase,'rewind')
  assert.equal(lesson.state,play(start,path))
  for(const m of back(path)){
    assert.equal(lesson.expected,m)
    lesson.observe([m])
  }
  assert.equal(lesson.phase,'explore')
  assert.equal(lesson.state,start)
  assert.equal(lesson.expected,'')
  return lesson
}

test('All four edges: follow, undo exactly, then solve independently before advancing',()=>{
  const lesson=start('U'),targets=new Set()
  for(let i=0;i<4;i++){
    const {target,path}=lesson.task
    assert(!targets.has(target))
    assert.deepEqual(new Set(lesson.task.keep),targets)
    targets.add(target)
    explore(lesson)
    assert.equal(lesson.stats.tasks,i)
    let result
    for(const m of path){
      assert.equal(lesson.expected,'')
      result=lesson.observe([m])
    }
    assert.equal(result,i===3?'done':'next')
    assert.equal(count(lesson),i+1)
    assert.equal(lesson.stats.independent,i+1)
  }
  assert.equal(lesson.phase,'done')
  assert.equal(lesson.stats.tasks,4)
  assert.equal(lesson.snapshot(),undefined)
  assert.equal(lesson.observe(['F']),'idle')
  assert.equal(start('D').phase,'done')
})

test('Letter cues reveal a centre only on demand and clear on each observed move',()=>{
  const lesson=start('F')
  for(const m of ["F'",'F']){
    assert.equal(lesson.expected,m)
    assert.equal(lesson.reveal,false)
    assert(lesson.showFace())
    assert(lesson.reveal)
    assert(!lesson.showFace())
    lesson.observe([m])
    assert(!lesson.reveal)
  }
  assert.equal(lesson.phase,'explore')
  assert(!lesson.showFace())
  assert.equal(lesson.stats.faces,2)
  assert(lesson.assistWith('one'))
  assert(!lesson.reveal)
  assert(lesson.showFace())
  assert.equal(lesson.observe(["F'"]),'done')
  assert(!lesson.reveal)
  assert(!lesson.showFace())
  assert.equal(lesson.stats.faces,3)
  assert.equal(lesson.stats.independent,0)
})

test('Corrections on both passes follow the physical cube even if the learner mis-turns again',()=>{
  const lesson=start('F')
  let actual=lesson.state
  for(const prompt of ["F'",'F']){
    const anchor=actual
    for(const m of ['R','B',"B'","R'"]){
      actual=turn(actual,m)
      lesson.observe([m])
      assert.equal(lesson.state,actual)
    }
    assert.equal(lesson.state,anchor)
    assert.equal(lesson.expected,prompt)
    actual=turn(actual,prompt)
    lesson.observe([prompt])
  }
  assert.equal(lesson.phase,'explore')
  assert.deepEqual(lesson.stats.mistakes,{"F'":{R:1},F:{R:1},"R'":{B:2}})
  assert.equal(lesson.stats.attempts,10)
})

test('A half turn accepts two quarters in either direction, but not two cancelling quarters',()=>{
  for(const q of ['F',"F'"]){
    const lesson=start('F2')
    assert.equal(lesson.expected,'F2')
    assert.equal(lesson.observe([q]),'half')
    assert.equal(lesson.expected,q)
    assert.equal(lesson.observe([inverse(q)]),'restored')
    assert.equal(lesson.expected,'F2')
    assert.equal(lesson.state,lesson.task.start)
    assert.equal(lesson.observe([q]),'half')
    assert.equal(lesson.observe([q]),'rewind')
    assert.equal(lesson.state,home)
    assert.equal(lesson.observe([q]),'half')
    assert.equal(lesson.observe([q]),'explore')
    assert.equal(lesson.state,lesson.task.start)
    assert(lesson.assistWith('one'))
    assert.equal(lesson.observe([q]),'half')
    assert.equal(lesson.expected,q)
    assert.equal(lesson.observe([q]),'done')
    assert.equal(lesson.stats.hints,1)
  }
})

test('Interrupting a half turn requires recovering the checkpoint before continuing',()=>{
  const lesson=start('F2')
  lesson.observe(["F'"])
  assert.equal(lesson.observe(['L']),'wrong')
  assert.equal(lesson.expected,"L'")
  lesson.observe(["L'"])
  assert.equal(lesson.expected,'F')
  assert.equal(lesson.observe(['F']),'restored')
  assert.equal(lesson.expected,'F2')
  assert.equal(lesson.observe(['F2']),'rewind')
})

test('A five-second offer recurs after another minute of unaided exploration',()=>{
  const lesson=start('F')
  lesson.advance(120000)
  assert(!lesson.offer)
  explore(lesson)
  for(const ms of [NaN,Infinity,0,-1])lesson.advance(ms)
  lesson.advance(59999)
  assert(!lesson.offer)
  lesson.observe(['D'])
  lesson.advance(1)
  assert(lesson.offer)
  assert.equal(lesson.expected,'')
  lesson.advance(4999)
  assert(lesson.offer)
  lesson.advance(1)
  assert(!lesson.offer)
  lesson.advance(59999)
  assert(!lesson.offer)
  lesson.advance(1)
  assert(lesson.offer)
  lesson.dismiss()
  assert(!lesson.offer)
  lesson.advance(60000)
  assert(lesson.offer)
  assert(lesson.assistWith('one'))
  assert(!lesson.offer)
  lesson.advance(60000)
  assert(!lesson.offer)
  assert.equal(lesson.stats.exploreTime,245000)
  assert.equal(lesson.stats.time,365000)
})

test('An exploratory solution must also restore previously aligned edges',()=>{
  const lesson=explore(start('F'))
  assert.equal(lesson.observe(['B']),'protect')
  assert.equal(lesson.observe(["F'"]),'protect')
  assert(crossReady(lesson.state,lesson.task.target))
  assert.equal(lesson.stats.tasks,0)
  assert.equal(lesson.stats.broken,1)
  assert.equal(lesson.observe(["B'"]),'done')
  assert.equal(count(lesson),4)
  assert.equal(lesson.stats.independent,1)
  assert.deepEqual(lesson.stats.mistakes,{})
})

test('Free exploration can align several edges at once, even by an unexpected route',()=>{
  const lesson=explore(start('U'))
  assert.equal(lesson.observe(['D']),'trying')
  assert.equal(lesson.observe(["D'"]),'trying')
  assert.equal(lesson.stats.loops,1)
  assert.equal(lesson.observe(["U'"]),'done')
  assert.equal(count(lesson),4)
  assert.equal(lesson.stats.tasks,1)
  assert.equal(lesson.stats.independent,1)
})

test('A single hint vanishes after the step; full assistance replans after a detour',()=>{
  const lesson=explore(start('F'))
  lesson.observe(['B'])
  assert(lesson.assistWith('one'))
  assert(!lesson.assistWith('one'))
  assert.equal(lesson.observe([lesson.expected]),'continue')
  assert.equal(lesson.expected,'')
  assert(lesson.assistWith('full'))
  lesson.observe(['U'])
  assert.equal(lesson.assist,'full')
  for(let i=0;lesson.phase==='explore'&&i<8;i++){
    assert(lesson.expected)
    lesson.observe([lesson.expected])
  }
  assert.equal(lesson.phase,'done')
  assert.equal(lesson.stats.hints,2)
  assert.equal(lesson.stats.independent,0)
  assert.deepEqual(lesson.stats.mistakes,{})
})

test('A saved lesson can resume mid-correction, mid-rewind and after one quarter of a half turn',()=>{
  let lesson=start('U')
  const path=lesson.task.path
  function resume(){
    const draft=save(lesson),{state,phase,expected}=lesson
    lesson=CrossLesson.resume(state,draft)
    assert(lesson)
    assert.equal(lesson.state,state)
    assert.equal(lesson.expected,expected)
    assert.equal(lesson.phase,phase)
    assert.deepEqual(save(lesson),draft)
  }
  for(const m of [...path,...back(path)]){
    const wrong=m[0]==='L'?'B':'L'
    lesson.observe([wrong])
    resume()
    lesson.observe([inverse(wrong)])
    assert.equal(lesson.expected,m)
    if(m.endsWith('2')){
      assert.equal(lesson.observe([m[0]]),'half')
      resume()
    }
    lesson.observe([lesson.expected])
    resume()
  }
  assert.equal(lesson.phase,'explore')
  lesson.advance(42000)
  lesson.observe(['D'])
  resume()
  lesson.advance(18000)
  assert(lesson.offer)
  assert(lesson.assistWith('one'))
  lesson=CrossLesson.resume(lesson.state,save(lesson))
  assert.equal(lesson.expected,'')
  assert(lesson.helped)
  lesson.observe(["U'"])
  assert.equal(lesson.stats.independent,0)
  assert.equal(lesson.stats.tasks,1)
})

test('Discard invalid drafts and drafts that do not fit the physical cube',()=>{
  const lesson=start('F')
  lesson.observe(['R'])
  const draft=save(lesson)
  for(const bad of [null,{}, {...draft,start:'?'},{...draft,phase:'done'},
    {...draft,index:-1},{...draft,extra:['?']},{...draft,half:'B'},
    {...draft,stats:{...draft.stats,time:-1}}]){
    assert.equal(CrossLesson.resume(lesson.state,bad),null)
  }
  assert.equal(CrossLesson.resume(turn(home,'R'),draft),null)
})

test('Re-recognition uses the observed end state and does not invent graded mistakes',()=>{
  const lesson=start('F2')
  assert.equal(lesson.observe([]),'idle')
  assert.throws(()=>lesson.observe(['F','X']))
  assert.equal(lesson.state,lesson.task.start)
  assert.equal(lesson.observe(['L','B'],true),'uncertain')
  assert.equal(lesson.expected,"B'")
  assert.equal(lesson.observe(["B'","L'"],true),'restored')
  assert.equal(lesson.observe(['F','F'],true),'rewind')
  assert.equal(lesson.observe(['F2'],true),'explore')
  assert.equal(lesson.observe(["L","F'"],true),'protect')
  assert.equal(lesson.observe(["F","L'","F2"],true),'done')
  assert.equal(lesson.stats.attempts,0)
  assert.equal(lesson.stats.exploreMoves,0)
  assert.deepEqual(lesson.stats.mistakes,{})
})

test('A batch spanning several prompts lands on the right checkpoint on either pass',()=>{
  for(const partial of [false,true]){
    const lesson=start('U')
    const {path,start:original}=lesson.task
    assert(path.length>=3)
    for(const route of [path,back(path)]){
      if(partial){
        assert.equal(lesson.observe(route.slice(0,2),true),'aligned')
        assert.equal(lesson.index,2)
        assert.equal(lesson.expected,route[2])
        lesson.observe(route.slice(2),true)
      }else lesson.observe(route,true)
      if(route===path){
        assert.equal(lesson.phase,'rewind')
        assert.equal(lesson.state,play(original,path))
      }
    }
    assert.equal(lesson.phase,'explore')
    assert.equal(lesson.state,original)
    assert.equal(lesson.stats.attempts,0)
    assert.deepEqual(lesson.stats.mistakes,{})
  }
})
