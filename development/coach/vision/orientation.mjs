import {angle,closest,corr,mul,transpose,viewBasis} from '../../src/adapters/puzzles/333/review/view-math.js'

// Matrices map the fixed R/U/F axes to screen right, up and toward the viewer.
// A desk camera and the learner usually face one another, both looking down.
// Rotate the frame in 3D. Mirroring an image would exchange handedness.
export const whiteTop=viewBasis('front',23,0)
export const desk=mul(whiteTop,transpose(viewBasis('back',20,0)))
export const eyeMap=camera=>mul(whiteTop,transpose(camera))
export const toEye=(r,map=desk)=>mul(map,r)
export const rowsOf=r=>[r.slice(0,3),r.slice(3,6),r.slice(6,9)]
const unit=q=>{
  const mag=Math.hypot(...q)
  return q.map(x=>x/mag)
}
function quaternion(r){
  const [a,b,c,d,e,f,g,h,i]=r
  if(a+e+i>0)return unit([1+a+e+i,h-f,c-g,d-b])
  if(a>=e&&a>=i)return unit([h-f,1+a-e-i,b+d,c+g])
  if(e>=i)return unit([c-g,b+d,1-a+e-i,h+f])
  return unit([d-b,c+g,h+f,1-a-e+i])
}
function matrix([w,x,y,z]){
  return [
    1-2*(y*y+z*z),2*(x*y-w*z),2*(x*z+w*y),
    2*(x*y+w*z),1-2*(x*x+z*z),2*(y*z-w*x),
    2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)
  ]
}
function proper(r){
  if(!r||r.length!==9||!r.every(Number.isFinite))return false
  const [a,b,c,d,e,f,g,h,i]=r
  const det=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g)
  return Math.abs(det-1)<.04&&Math.abs(corr(r,r)-3)<.08
}
// Interpolate along the short arc even through 180° and vertical grips.
export function between(a,b,k){
  const q=quaternion(a),p=quaternion(b)
  const dot=q.reduce((s,v,j)=>s+v*p[j],0)
  const sign=dot<0?-1:1
  const t=Math.acos(Math.min(1,Math.abs(dot)))
  if(t<.00001)return b
  const l=Math.sin((1-k)*t),r=Math.sin(k*t)*sign
  return matrix(unit(q.map((v,j)=>v*l+p[j]*r)))
}
export function grip(r,prev){
  const best=closest(r)
  // Don't flicker between two labels when a diagonal is aimed at the eye.
  return prev&&corr(r,best.rows)-corr(r,prev.rows)<.19?prev:best
}
export class PoseStream{
  current=null
  target=null
  suspect=null
  last=-Infinity
  steady=0
  accept(raw,t){
    if(!Number.isFinite(t)||t<=this.last||!proper(raw))return false
    const r=matrix(quaternion(raw))
    const dt=t-this.last
    const distance=this.target?angle(this.target,r):0
    // Require a second measurement to confirm a discontinuous axis change.
    // Changing the rendering must never manufacture a face turn.
    if(this.target&&distance>Math.min(1.22,.43+dt*10)){
      if(!this.suspect||t-this.suspect.t>.34||angle(this.suspect.r,r)>.49){
        this.suspect={t,r}
        this.steady=0
        return false
      }
    }
    this.suspect=null
    this.steady=dt<.28&&distance<.079?this.steady+1:1
    if(!this.current||dt>.7)this.current=r
    if(!this.target||distance>.011||dt>.7)this.target=r
    this.last=t
    return true
  }
  step(ms){
    if(!this.target||this.current===this.target)return false
    const d=angle(this.current,this.target)
    // Dampen small measurement jitter, catch up faster on deliberate flips.
    const tau=60-40*Math.min(1,d/.28)
    this.current=d<.003?this.target:between(this.current,this.target,1-Math.exp(-Math.max(1,ms)/tau))
    return true
  }
}
export function cameraMode(mode,current,map){
  if(mode==='fixed'||!current)return null
  return mode==='camera'?current:toEye(current,map)
}
export function faceVisible(r,face){
  const axis='RUF'.indexOf(face)
  return (axis>=0?r[6+axis]:-r[6+'LDB'.indexOf(face)])>.16
}
