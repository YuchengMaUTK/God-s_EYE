import test from 'node:test'
import assert from 'node:assert/strict'
import {FACES,home,play,list,checkState} from '../cube.mjs'
import {assemble,rotateFace,splitFaces,nextNeighbour} from '../vision/face-order.mjs'
import {FaceBurst,duplicate,classifyBatch,centreVote,faceReference,resolvePair,inspectFace} from '../vision/face-burst.mjs'
import {calibrated,warmPair} from '../vision/evidence.mjs'
import {supportedState} from '../vision/face-match.mjs'
import {frames} from '../vision/evidence.mjs'

const start=play(home,list("L2 U B D' R U2 F B L' U F' D2 B R2"))
const other=play(home,list('D F'))
const labels=c=>Array.from(FACES,f=>+(c===f))
const shotCells=face=>[...face].map(c=>({
  p:labels(c),w:.9,rgb:{U:[222,220,221],R:[207,16,22],F:[20,198,42],D:[226,218,14],L:[235,112,18],B:[21,55,226]}[c]}))

test('The six photos are an unordered, independently quarter-turned set, with no colour edits',()=>{
  assert.equal(rotateFace('012345678'),'630741852')
  const expected=splitFaces(start)
  const input=[5,3,2,1,4,0].map((k,i)=>rotateFace(expected[k],[3,2,1,0,2,3][i]))
  const saved=input.slice()
  const result=assemble(input)
  assert.equal(result.tried,4**6);assert.deepEqual(result.solutions,[start])
  assert.deepEqual(input,saved)
  assert.deepEqual(assemble(splitFaces(home)).solutions,[home])
})
test('Identical colours on each cubie still require physical orientation and parity',()=>{
  const swap=(s,pairs)=>{
    const a=[...s]
    for(const [i,j] of pairs)[a[i],a[j]]=[a[j],a[i]]
    return a.join('')
  }
  const impossible=[
    'B'+home.slice(1),swap(home,[[7,19]]),swap(home,[[5,7],[10,19]]),
    swap(home,[[8,9],[8,20]]),home.slice(0,4)+'R'+home.slice(5)
  ]
  for(const s of impossible){
    const r=assemble(splitFaces(s))
    assert.equal(r.tried,4096)
    assert.deepEqual(r.solutions,[])
    assert(r.issue)
  }
  assert.equal(assemble(splitFaces('-'+home.slice(1))).solutions.length,0)
})
test('Deterministic scrambles stay among the solutions after flipping and reordering photos',()=>{
  let seed=592868
  const pick=n=>Math.floor((seed=(Math.imul(1664525,seed)+1013904223)>>>0)*n/4294967296)
  for(let i=0;i<12;i++){
    const moves=Array.from({length:i+4},()=>FACES[pick(6)]+['',"'",'2'][pick(3)])
    const state=play(home,moves)
    const reordered=splitFaces(state).map(s=>rotateFace(s,pick(4)))
    for(let k=5;k>0;k--){
      const j=pick(k+1)
      ;[reordered[k],reordered[j]]=[reordered[j],reordered[k]]
    }
    const {solutions,tried}=assemble(reordered)
    assert.equal(tried,4096)
    assert(solutions.includes(state))
    assert(solutions.every(s=>!checkState(s)))
  }
})
test('On ambiguous photos, centre of actual top neighbour singles out the original, including rotated photos',()=>{
  const neighbourhood={U:'BRFL',R:'UBDF',F:'URDL',D:'FRBL',L:'UFDB',B:'ULDR'}
  for(const scramble of ["U","D F","U2 D2","F2","B L L","D' L'"]){
    const state=play(home,list(scramble))
    const photos=splitFaces(state).map((s,i)=>rotateFace(s,i%4)).reverse()
    let {solutions}=assemble(photos)
    assert(solutions.includes(state))
    assert(solutions.every(s=>!checkState(s)))
    if(scramble==='D F')assert.equal(solutions.length,2)
    let rounds=0
    while(solutions.length>1){
      const choice=nextNeighbour(photos,solutions)
      const actual=5-choice.photo
      const above=neighbourhood[FACES[actual]][(-actual)&3]
      solutions=choice.groups[above]
      assert(solutions.includes(state))
      assert(++rounds<=6)
    }
  }
})
test('One face cannot disambiguate. Two or more reliable centres plus distinctive stickers can',()=>{
  const {solutions}=assemble(splitFaces(other))
  const {rows:r,ids}=frames[0]
  for(const s of solutions){
    const points=Array.from({length:27},(_,i)=>({i,p:labels(s[ids[i]]),w:1}))
    assert.equal(supportedState({r,points:points.slice(0,9)},solutions),null)
    assert.equal(supportedState({r,points},solutions),s)
    assert.equal(supportedState({r,points:points.filter(p=>p.i%9!==4)},solutions),null)
  }
})
test('Reject stale or moving frames, repeated faces at any rotation and missing photographs',()=>{
  const build=(s,offset=0)=>({photo:{},cells:shotCells(s),quality:6,grid:Array.from({length:16},(_,i)=>[offset+i%4/4,Math.floor(i/4)/4])})
  const a=start.slice(0,9)
  const trial=new FaceBurst()
  trial.add(build(a),10)
  assert(trial.finish(22,[]).error)
  assert(trial.needsLastFrame(300,239,315))
  assert(!trial.needsLastFrame(300,308,315))
  assert(!trial.needsLastFrame(300,239,621))
  assert(!trial.needsLastFrame(751,300,780))
  trial.add(build(a,.25),110)
  assert(trial.finish(150,[]).error)
  trial.add(build(a,.25),220)
  assert(!trial.needsLastFrame(300,239,315))
  const {shot}=trial.finish(240,[])
  assert.equal(shot.colors,a)
  assert(trial.finish(700,[]).error)
  assert.equal(duplicate(shot,build(rotateFace(a,3))),true)
  assert.match(trial.finish(241,[build(rotateFace(a))]).error,/重复/)
  trial.add(null,260)
  assert(trial.finish(285,[]).error)
  const insufficient=new FaceBurst()
  for(const t of [1,122,255])insufficient.add({...build(a),photo:undefined},t)
  assert(insufficient.finish(275,[]).error)
})
test('One occupied centre and a different pattern trigger a comparison without filling another slot',()=>{
  const burst=new FaceBurst()
  const grid=Array.from({length:16},(_,i)=>[i%4/4,Math.floor(i/4)/4])
  for(const t of [1,110])burst.add({grid,cells:shotCells('UUUUFUUUU'),photo:{},quality:7},t)
  const first={colors:'RRRRFRRRR',cells:shotCells('RRRRFRRRR')}
  assert.equal(burst.centre,'F')
  const conflict=burst.finish(120,[first])
  assert.equal(conflict.conflict,first)
  assert.equal(conflict.candidate.colors,'UUUUFUUUU')
  assert.equal(conflict.shot,undefined)
  assert.equal(conflict.error,undefined)
  assert.equal(conflict.repeat,undefined)
  assert.equal(burst.finish(120,[null],'F').shot.slot,'F')
  assert.match(burst.finish(120,[null],'U').error,/白色/)
  const unknown=new FaceBurst()
  const cells=shotCells('UUUUFUUUU')
  cells[4]={p:Array(6).fill(1/6),w:.9,rgb:[20,20,20]}
  for(const t of [0,120])unknown.add({grid,cells,photo:{},quality:7},t)
  assert.equal(unknown.centre,null)
  assert.match(unknown.finish(140,[]).error,/没看清中心色/)
})
test('A corrected red or orange centre stays corrected in batch reading and rotated duplicate checks',()=>{
  const make=colors=>({slot:colors[4],colors,cells:shotCells(colors)})
  for(const occupied of ['L','R','B']){
    const free=occupied==='L'?'R':occupied==='R'?'L':'F'
    for(const side of ['prior','current']){
      const prior=make('UUUU'+occupied+'UUUU'),current=make('DDDD'+occupied+'DDDD')
      assert.equal(inspectFace(current,occupied,[prior]).conflict,prior)
      assert.equal(resolvePair(prior,current,[free],side,free),true)
      const fixed=side==='prior'?prior:current
      const other=fixed===prior?current:prior
      assert.equal(other.colors[4],occupied)
      assert.equal(fixed.slot,free)
      const identical=make(rotateFace(fixed.colors.replace(free,occupied)))
      assert.equal(inspectFace(identical,occupied,[prior,current]).conflict,fixed)
      assert.equal(inspectFace(identical,occupied,[prior,current]).repeat,true)
      classifyBatch([prior,current])
      assert.equal(fixed.colors[4],free)
    }
  }
})
test('A retake can correct the fresh photo only, never a confirmed neighbour or an occupied centre',()=>{
  const prior={colors:'LLLLLLLLL',confirmed:true},current={colors:'UUUULUUUU'}
  assert(!resolvePair(prior,current,['R'],'prior','R',true))
  assert(!resolvePair(prior,current,['R'],'current','U',true))
  assert(!resolvePair(prior,current,['R'],'current','L',true))
  assert.equal(current.colors,'UUUULUUUU')
  assert(resolvePair(prior,current,['R'],'current','R',true))
  assert.equal(current.colors,'UUUURUUUU')
  assert.deepEqual(prior,{colors:'LLLLLLLLL',confirmed:true})
})
test('A new capture cannot recolour a photo the user has already edited',()=>{
  const shots=splitFaces(start).map(s=>({colors:s,cells:shotCells(s)}))
  classifyBatch(shots)
  const changed=shots[0].colors='FRUBLDRUL'
  const fresh=rotateFace(shots[5].colors)
  shots[5]={colors:fresh,cells:shotCells(fresh)}
  classifyBatch(shots)
  assert.equal(shots[0].colors,changed)
  assert.equal(shots[5].colors,fresh)
})
test('A white centre with a red logo uses the outer sticker; dubious exposure is left to the network',()=>{
  const red=labels('R')
  const white=centreVote(red,[231,226,218])
  assert(white[0]>.5)
  assert.deepEqual(centreVote(red,[29,27,23]),red)
  assert.deepEqual(centreVote(red,[219,22,31]),red)
})
test('The two warm colours use separate samples and never train on a single frame',()=>{
  const shots=splitFaces(start).map(s=>({colors:s,cells:shotCells(s)}))
  assert.equal(faceReference(shots).warm,undefined)
  const fromCamera=shots.map(({cells})=>{
    const burst=new FaceBurst()
    const grid=Array.from({length:16},(_,i)=>[i%4/4,Math.floor(i/4)/4])
    for(const t of [20,125])burst.add({grid,cells,photo:{},quality:8},t)
    return burst.finish(150,[]).shot
  })
  const [red,orange]=faceReference(fromCamera).warm
  assert(red<.1&&orange>.4)
  assert(!('photo' in fromCamera[0].cells[0].samples[0]))
})
test('Warm references need two populations. Reviewed stickers separate red and orange in this light',()=>{
  const red=[134,49,22],orange=[130,79,27]
  const warm=(rgb,p=labels('L'))=>({rgb,p,w:.9})
  assert(!warmPair([red,red,red,red,red].map(rgb=>[warm(rgb)])))
  const pair=warmPair([red,red,orange,orange].map(rgb=>[warm(rgb)]))
  assert(pair&&pair[0]<pair[1])
  const shots=['R','L'].map(f=>({colors:f.repeat(9),confirmed:true,
    cells:Array.from({length:9},()=>warm(f==='R'?red:orange))}))
  const refs=faceReference(shots)
  assert(calibrated(labels('L'),red,refs)[1]>.8)
  assert(calibrated(labels('R'),orange,refs)[4]>.8)
  assert.equal(calibrated(labels('U'),red,refs)[0],1)
  const scanned=shots.map(s=>({...s,slot:s.colors[4],confirmed:false}))
  assert.deepEqual(faceReference(scanned).warm,refs.warm)
  classifyBatch(scanned)
  assert.equal(scanned[0].colors,'RRRRRRRRR')
  assert.equal(scanned[1].colors,'LLLLLLLLL')
  const burst=new FaceBurst()
  const cells=shotCells('RLLRRUFFF')
  for(let i=0;i<5;i++)cells[i]=warm([1,2].includes(i)?orange:red)
  const grid=Array.from({length:16},(_,i)=>[i%4/4,Math.floor(i/4)/4])
  for(const t of [10,110,210])burst.add({cells,grid,photo:{},quality:9},t)
  assert.equal(burst.preview([]),'R')
  assert.equal(burst.finish(250,[]).shot.slot,'R')
})
