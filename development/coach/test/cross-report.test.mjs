import test from 'node:test'
import assert from 'node:assert/strict'
import {crossReport} from '../cross-report.mjs'
import {exportData,importData} from '../learner.mjs'
import {home,turn} from '../cube.mjs'
import {CrossLesson} from '../cross-lesson.mjs'

const sample={
  time:91000,initial:1,tasks:3,independent:2,hints:2,faces:3,
  exploreTime:63000,exploreMoves:19,broken:1,loops:0,attempts:12,mistakes:{R:{"R'":2},F:{U:1}}
}
const row={at:1700000000000,method:0,start:home,p:0,label:'测试',moves:['R',"R'"]}
const read=cross=>importData({version:2,days:{},sessions:[{...row,cross}]})

test('A white cross report survives export, is independent of its draft, and is optional for older sessions',()=>{
  const old=read(undefined)
  assert.ok(!('cross' in old.sessions[0]))
  const record=read({...sample,unneeded:{}})
  assert.deepEqual(record.sessions[0].cross,sample)
  record.sessions[0].crossDraft={pending:['F2']}
  const exported=exportData(record)
  assert.ok(!('crossDraft' in exported.sessions[0]))
  assert.deepEqual(record.sessions[0].crossDraft,{pending:['F2']})
  assert.deepEqual(importData(JSON.parse(JSON.stringify(exported))).sessions[0].cross,sample)
})
test('Report identifies the most frequent confusion and distinguishes exploration from guided errors',()=>{
  const report=crossReport(sample)
  for(const s of ['1分 31秒','2 / 3 条','9 / 12','21秒','求助 2 次','查看中心面 3 次','R 有 2 次拧成了 R′','红色中心','顺时针','碰乱'])assert.ok(report.includes(s),s)
  const clean=crossReport({...sample,attempts:0,mistakes:{},broken:0,loops:12})
  assert.match(clean,/12 次回到/)
  assert.doesNotMatch(clean,/拧成|NaN|Infinity|0 \/ 0/)
  const face=crossReport({...sample,mistakes:{F:{U:2},"R'":{"U'":1}}})
  assert.match(face,/误转了白色中心/)
  assert.match(face,/绿色中心/)
  assert.match(crossReport({...sample,mistakes:{B2:{B:2}}}),/半圈/)
})
test('A completed guided turn, rewind and exploration produce a readable report',()=>{
  const lesson=new CrossLesson(turn(home,'R'))
  lesson.advance(1200)
  assert.equal(lesson.observe([lesson.expected]),'rewind')
  assert.equal(lesson.observe([lesson.expected]),'explore')
  lesson.advance(4300)
  lesson.observe(['D'])
  lesson.observe(["D'"])
  assert.equal(lesson.observe(["R'"]),'done')
  const text=crossReport(read(lesson.stats).sessions[0].cross)
  for(const s of ['1 / 1 条','2 / 2','探索 3 步','开始时已对齐 3 条','1 次回到'])assert.ok(text.includes(s),s)
  assert.doesNotMatch(text,/拧成/)
})
test('Do not render untrusted notation or impossible counters from file or local storage',()=>{
  for(const r of [null,[],{},{...sample,time:-1},{...sample,exploreTime:sample.time+1},
    {...sample,independent:4},{...sample,tasks:4},{...sample,attempts:2},
    {...sample,hints:'<img>'},{...sample,mistakes:{R:{R:1}}},{...sample,mistakes:{U:{"<svg>":1}}},
    {...sample,mistakes:JSON.parse('{"__proto__":{"L":2}}')},{...sample,mistakes:{D:{U:-1}}}]){
    assert.throws(()=>read(r))
    assert.equal(crossReport(r),'')
  }
})

test('Per-stage reports roundtrip across both courses with validated numbers, no cross-only advice',()=>{
  const one={...sample,tasks:1,initial:0,independent:1,broken:0,loops:0,mistakes:{}}
  const sessions=[{...row,method:0,reports:{1:sample,2:sample,3:one,4:one,5:one,6:one}},
    {...row,method:1,reports:{1:sample,2:one,3:one},guided:true}]
  const profile=importData({version:2,days:{},sessions})
  const copy=importData(exportData(profile))
  assert.deepEqual(profile,copy)
  assert.equal(copy.sessions[1].guided,true)
  assert.match(crossReport(one,1,3),/1 \/ 1 题/)
  assert.match(crossReport(sample,1,1),/2 \/ 3 组/)
  for(const reports of [{4:one},{3:sample},{'0':sample},{'1':null},{wrong:sample}]){
    assert.throws(()=>importData({version:2,days:{},sessions:[{...row,method:1,reports}]}))
  }
})
