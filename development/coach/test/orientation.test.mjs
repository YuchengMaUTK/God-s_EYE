import assert from 'node:assert/strict'
import test from 'node:test'
import {PoseStream,grip,toEye,eyeMap,whiteTop,between,cameraMode,faceVisible} from '../vision/orientation.mjs'
import {I,viewBasis,angle,mul,transpose,FRAMES} from '../../src/adapters/puzzles/333/review/view-math.js'
import {CrossLesson} from '../cross-lesson.mjs'
import {crossHighlight} from '../cross-view.mjs'
import {turn,home} from '../cube.mjs'

const close=(r,q)=>assert(angle(r,q)<.001)
test('Opposite viewpoints keep handedness; one calibration accounts for arbitrary camera roll',()=>{
  const desk=viewBasis('back',20)
  close(toEye(desk),whiteTop)
  for(const {rows} of FRAMES){
    const sensor=mul(rows,desk)
    const map=eyeMap(sensor)
    close(mul(map,transpose(map)),I)
    close(toEye(sensor,map),whiteTop)
    for(const turn of FRAMES){
      const next=mul(sensor,turn.rows)
      close(cameraMode('eye',next,map),mul(whiteTop,turn.rows))
      close(cameraMode('camera',next,map),next)
      assert.equal(cameraMode('fixed',next,map),null)
    }
  }
  assert.equal(grip(whiteTop).top,'U')
  assert.equal(grip(whiteTop).front,'F')
  assert(!faceVisible(whiteTop,'D'))
  assert(!faceVisible(whiteTop,'B'))
  assert(faceVisible(whiteTop,'U'))
})
test('Interpolation is proper even through a 180 degree roll and through vertical poses',()=>{
  for(const x of FRAMES)for(const y of FRAMES){
    const mid=between(x.rows,y.rows,.5)
    close(mul(mid,transpose(mid)),I)
    assert(Math.abs(angle(x.rows,mid)-angle(y.rows,mid))<.0001)
    assert(Math.abs(angle(x.rows,y.rows)-2*angle(x.rows,mid))<.0001)
  }
})
test('One discontinuity, an invalid matrix or a pause cannot spin the model',()=>{
  const s=new PoseStream()
  const far=viewBasis('back',0)
  assert(!s.accept(null,0))
  assert(!s.accept([1,0,0,0,1,0,0,0,-1],.1))
  assert(!s.accept(Array(9).fill(NaN),.2))
  assert(s.accept(I,1))
  assert(!s.accept(far,1.03))
  assert(s.accept(I,1.06))
  assert(!s.accept(I,1.04))
  close(s.current,I)
  assert(!s.accept(far,1.1))
  assert(s.accept(far,1.15))
  for(let i=0;i<30;i++)s.step(16)
  close(s.current,far)
  assert(!s.accept(null,2))
  close(s.current,far)
})
test('Target edge stays visible regardless of the answer. A layer only lights on request.',()=>{
  const lesson=new CrossLesson(turn(home,'F'))
  const levels=()=>crossHighlight(lesson)
  assert.equal(levels().filter(x=>x===3).length,1)
  assert.equal(levels().filter(x=>x===2).length,0)
  assert(crossHighlight(lesson,false).every(x=>x===1))
  lesson.showFace()
  assert.equal(levels().filter(x=>x===3).length,1)
  assert.equal(levels().filter(x=>x===2).length,8)
  lesson.observe([lesson.expected])
  assert(!levels().includes(2))
  assert.equal(levels().filter(x=>x===3).length,1)
})
