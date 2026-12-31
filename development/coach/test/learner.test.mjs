import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,identity,describeProfile,pack,unpack,importData,exportData,addD0,practicedD0} from '../learner.mjs'
import {home,list,play} from '../cube.mjs'
test('Storage format roundtrip retains every move, including quarters of half turns',()=>{
  const moves=list("U U' U2 R R' R2 F F' F2 D D' D2 L L' L2 B B' B2")
  assert.equal(pack(moves).length,moves.length)
  assert.deepEqual(unpack(pack(moves)),moves)
})
test('Local date boundary, active days, pending replay, profile goal and level',()=>{
  const data=blank()
  data.person={name:'  小禾 ',level:1,goal:15}
  data.days={'2026-12-30':{turns:1,time:2010},'2026-12-31':{turns:0,hints:2},'2027-01-01':{runs:1}}
  data.sessions=[{start:home,seq:pack(['R']),done:false,method:0,spent:{0:2010},byStep:{0:1},byHelp:{}}]
  const q=describeProfile(data,new Date(2027,0,1,1))
  assert.equal(q.streak,2)
  assert.equal(q.daysActive,2)
  assert.equal(q.total.hints,2)
  assert.equal(q.week[5].date,'2026-12-31')
  assert.deepEqual(q.person,{name:'小禾',level:1,goal:15})
  assert.equal(q.next.state,play(home,['R']))
  assert.equal(q.stages[0][0].turns,1)
  assert.equal(q.stages[1][0].turns,0)
  assert.deepEqual(identity({name:5,level:-1,goal:Infinity}),{name:'',level:0,goal:10})
})
test('Equivalent recovery ranges survive a profile export and cannot exceed the recorded moves',()=>{
  const s={at:1700000000000,start:home,p:0,label:'实拍',moves:['R','F','L','U'],method:0,inferred:[[2,4]]}
  const doc=importData({version:2,sessions:[s],days:{}})
  assert.deepEqual(importData(exportData(doc)).sessions[0].inferred,[[2,4]])
  assert.throws(()=>importData({version:2,sessions:[{...s,inferred:[[2,5]]}],days:{}}))
})
test('Import old format, reject invalid moves, impossible completion, bad dates and corrupted data',()=>{
  const old={version:1,sessions:[{at:1700000000000,start:home,p:0,label:'实拍',moves:["F'"],method:0}],days:{}}
  const doc=importData(old)
  assert.deepEqual(importData(exportData(doc)),doc)
  assert.equal(doc.sessions[0].label,'实拍')
  assert.throws(()=>importData({...old,sessions:[{...old.sessions[0],moves:['R x']}]}))
  assert.throws(()=>importData({...old,sessions:[{...old.sessions[0],done:true}]}))
  assert.throws(()=>importData({...old,days:{'2027-02-30':{}}}))
  assert.throws(()=>importData({...old,sessions:[{...old.sessions[0],p:11}]}))
  assert.throws(()=>importData({...old,sessions:[{...old.sessions[0],start:'B'.repeat(54)}]}))
})
test('D0 stats survive export, count time once and leave the pending solve untouched',()=>{
  const data=importData({version:2,days:{},sessions:[{at:1,start:home,p:0,method:0,label:'实拍',moves:["F'"]}]})
  const date='2026-12-31',sessions=structuredClone(data.sessions)
  assert.equal(practicedD0(data.d0),false)
  const log=event=>addD0(data,event,date)
  log({type:'time',ms:1500.2})
  log({type:'time',ms:382.9})
  log({type:'answer',target:'U2',actual:'U2',ms:1542.1,hinted:true})
  log({type:'answer',target:'U2',actual:"U'",ms:428.3,hinted:false})
  log({type:'complete',warmup:false})
  log({type:'complete',warmup:true})
  log({type:'explore',move:"R'"})
  assert.equal(practicedD0(data.d0),true)
  assert.deepEqual(data.d0,{completed:1,warmups:1,explored:1,time:1883,
    byMove:{U2:{attempts:2,correct:1,hints:1,ms:1970,confusions:{"U'":1}}}})
  assert.deepEqual(data.days[date],{time:1883,turns:0,runs:0,hints:0,done:0})
  assert.deepEqual(data.sessions,sessions)
  const restored=importData(JSON.parse(JSON.stringify(exportData(data))))
  assert.deepEqual(restored,data)
  const info=describeProfile(restored,new Date(2026,11,31,23))
  assert.equal(info.streak,1)
  assert.equal(info.total.time,1883)
  assert.equal(info.next.state,play(home,["F'"]))
})
test('D0 ignores bad events and rejects invalid moves or impossible counts in imported stats',()=>{
  const data=blank()
  assert.equal(addD0(data,{type:'time',ms:-1}),false)
  assert.equal(addD0(data,{type:'answer',target:'D',actual:'?',ms:4}),false)
  assert.equal(addD0(data,{type:'explore',move:'x'}),false)
  assert.equal(practicedD0(data.d0),false)
  const doc=exportData(data)
  const row={attempts:1,correct:0,confusions:{D:1}}
  for(const byMove of [{'<b>':row},{F:{...row,hints:2}},{F:{...row,correct:1}},{F:{...row,confusions:{F:1}}},{F:{...row,confusions:{'D!':1}}}]){
    assert.throws(()=>importData({...doc,d0:{byMove}}))
  }
})
