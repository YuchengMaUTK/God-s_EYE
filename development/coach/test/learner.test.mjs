import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,identity,describeProfile,pack,unpack,importData,exportData} from '../learner.mjs'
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
