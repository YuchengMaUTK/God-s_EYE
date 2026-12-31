import test from 'node:test'
import assert from 'node:assert/strict'
import {home,turn,play,back,slot,stageSample,stageOf,tracks,progress,lastLayer,
  pairCases,checkState} from '../cube.mjs'
import {StageLesson} from '../cross-lesson.mjs'
import {requirements,hintPath} from '../course-plan.mjs'

const scrambled=i=>{
  let state=home
  for(let j=0;j<23;j++){
    i=(Math.imul(1664525,i)+1013904223)>>>0
    state=turn(state,'FRUBLD'[(i>>>8)%6]+['','2',"'"][(i>>>18)%3])
  }
  return state
}
const resume=c=>{
  const d=StageLesson.resume(c.state,JSON.parse(JSON.stringify(c.snapshot())),c.method)
  assert(d)
  assert.equal(d.stage,c.stage)
  assert.equal(d.phase,c.phase)
  assert.deepEqual(d.task,c.task)
  return d
}

test('Both full courses stay synchronized with a separate replay through guide, inverse and exploration',()=>{
  for(const method of [0,1]){
    const covered=new Set()
    for(let n=1;n<=40;n++){
      let state=scrambled(n)
      for(let guard=0;state!==home&&guard<8;guard++){
        const c=StageLesson.current(state,method)
        assert(c?.task)
        covered.add(c.stage)
        const initialStage=c.stage
        for(let i=0;c.task;i++){
          assert(i<4)
          const {path,start}=c.task
          for(const [phase,steps] of [['guide',path],['rewind',back(path)],['explore',path]]){
            assert.equal(c.phase,phase)
            if(phase==='explore')assert.equal(c.state,start)
            for(const m of steps){
              assert.equal(c.expected,phase==='explore'?'':m)
              c.observe([m])
              state=turn(state,m)
              assert.equal(c.state,state)
              assert.equal(c.stage,initialStage)
            }
          }
        }
        assert.equal(c.phase,'done')
        assert.equal(c.stats.independent,c.stats.tasks)
        assert(state===home||stageOf(state,method)>initialStage)
      }
      assert.equal(state,home)
      assert.equal(StageLesson.current(state,method),null)
    }
    assert.deepEqual([...covered].sort(),tracks[method].map((_,i)=>i))
  }
})

test('Every stage can recover from a detour, a mid-algorithm reload and repeated single hints',()=>{
  for(const method of [0,1])for(const stage of tracks[method].keys()){
    const origin=stageSample(stage,method,scrambled(368))
    let c=StageLesson.current(origin,method)
    assert.equal(c.stage,stage)
    assert.equal(c.task.focus.length>0,true)
    assert.equal(c.task.focus.length<=8,true)
    assert.equal(StageLesson.resume(origin,c.snapshot(),1-method),null)
    for(const phase of ['guide','rewind']){
      const wrong=c.expected[0]==='R'?'U':'R'
      assert.equal(c.observe([wrong]),'wrong')
      c=resume(c)
      c.observe([c.expected])
      while(c.phase===phase){
        c=resume(c)
        c.observe([c.expected])
      }
    }
    assert.equal(c.state,origin)
    const original=c.task
    const detour=[['R','F','L2'],['F2','U','B'],['R2','D','B']].find(a=>!requirements(play(origin,a),original).pass)
    c.observe(detour,true)
    assert.equal(c.phase,'explore')
    c=resume(c)
    c.advance(60000)
    assert(c.offer)
    for(let j=0;!c.stats.tasks;j++){
      assert(j<180)
      c.assistWith('one')
      const m=c.expected
      assert(m)
      c.observe([m])
      if(c.task?.start===origin)assert.equal(c.expected,'')
      if(j===1&&stage&&c.task?.start===origin)c=resume(c)
    }
    assert(requirements(c.state,original).pass)
    assert.equal(c.stats.independent,0)
    assert.equal(c.stats.tasks,1)
    assert.equal(c.stats.attempts>=4,true)
  }
})
test('Full help preserves the requested slot after arbitrary exploration, including split half turns',()=>{
  for(const method of [0,1])for(let stage=0;stage<tracks[method].length;stage++){
    const start=stageSample(stage,method,scrambled(39))
    for(let n=0;n<8;n++){
      const c=StageLesson.current(start,method),task=c.task
      const state=scrambled(623+n)
      const path=hintPath(state,task)
      assert(requirements(play(state,path),task).pass)
      c.observe(task.path,true);c.observe(back(task.path),true)
      c.observe(['U','R','F2'],true)
      c.assistWith('full')
      c.observe(['B','L'],true)
      for(let j=0;c.phase==='explore';j++){
        assert(j<250)
        const m=c.expected
        assert(m)
        if(m.endsWith('2')){
          const q=m[0]+"'"
          c.observe([q])
          if(c.phase==='explore'&&c.expected===q)c.observe([q])
        }else c.observe([m])
      }
      assert(requirements(c.state,task).pass)
    }
  }
})

test('All 41 pair, 57 orientation and 21 permutation practice examples are distinct and physically solvable',()=>{
  const drills=[pairCases(),lastLayer.cases(2),lastLayer.cases(3)]
  assert.deepEqual(drills.map(d=>d.length),[41,57,21])
  for(const [i,bank] of drills.entries()){
    assert.equal(new Set(bank.map(e=>e.state)).size,bank.length)
    for(const {state,moves} of bank){
      assert.equal(checkState(state),'')
      assert.equal(stageOf(state,1),i+1)
      if(i===0)assert.equal(progress(state,1,1).filter(Boolean).length,3)
      assert.equal(play(state,moves),home)
      const step=StageLesson.current(state,1)
      assert(requirements(play(state,step.task.path),step.task).pass)
    }
  }
})

// Enumerate independently from the pattern table, in physically right-handed
// order. Reject odd permutation parity. Precompose each selected algorithm
// once so the complete 62,208-position check stays cheap on a single core.
test('All 62,208 legal last layers keep F2L, orient the yellow face and reach 54/54',()=>{
  const places=['DF','DR','DB','DL','DFR','DRB','DBL','DLF']
  const cells=places.map(id=>Array.from(id,f=>slot(id).cells[slot(id).slot.indexOf(f)]))
  function permute(rest,odd=0){
    if(!rest.length)return [{order:[],odd}]
    return rest.flatMap((v,i)=>permute(rest.filter(x=>x!==v),odd^(i&1)).map(x=>({order:[v,...x.order],odd:x.odd})))
  }
  const edges=permute([0,1,2,3]),corners=permute([4,5,6,7])
  const alphabet=Array.from({length:54},(_,i)=>String.fromCharCode(65+i)).join('')
  const cache=new Map()
  const apply=(state,stage)=>{
    const {moves}=lastLayer.match(state,stage)
    if(!cache.has(moves))cache.set(moves,Array.from(play(alphabet,moves),v=>v.charCodeAt(0)-65))
    return cache.get(moves).map(i=>state[i]).join('')
  }
  const seen=new Set(),perms=new Set()
  let n=0
  for(const e of edges)for(const c of corners){
    if(e.odd!==c.odd)continue
    const positions=e.order.concat(c.order)
    for(let code=0;code<216;code++){
      let k=code,flip=0,twist=0
      const state=[...home]
      for(let i=0;i<8;i++){
        const value=places[positions[i]],len=value.length
        const shift=i===3?flip%2:i===7?(6-twist)%3:k%len
        if(i!==3&&i!==7)k=Math.floor(k/len)
        if(i<4)flip+=shift
        else twist+=shift
        cells[i].forEach((j,h)=>state[j]=value[(h+shift)%len])
      }
      const s=state.join('')
      if(n%127===0)assert.equal(checkState(s),'')
      const oriented=apply(s,2)
      assert.equal(oriented.slice(27,36),'DDDDDDDDD')
      assert.equal(apply(oriented,3),home)
      seen.add(s.replace(/[^D]/g,'-'));perms.add(oriented)
      n++
    }
  }
  assert.deepEqual([n,seen.size,perms.size],[62208,216,288])
})
