import {FACES} from '../cube.mjs'
import {exposure,relativeVote} from './relative.mjs'
import {FRAMES,mul,angle} from '../../src/adapters/puzzles/333/review/view-math.js'
export const centers=[4,13,22,31,40,49]
export const frames=FRAMES.map(f=>({...f,ids:Uint8Array.from(f.indices)}))
export const strongest=a=>a.indexOf(Math.max(...a))
export function describe(p){
  const v=strongest(p)
  return {best:FACES[v],conf:p[v]}
}
const clip=x=>Math.max(0,Math.min(1,x))
const feature=v=>{
  const l=Math.max(...v)
  return [...v.map(x=>x/Math.max(32,l)),l/480]
}
// Estimate the two warm hues on this cube, once per sticker (not per frame).
// Subtracting the achromatic part makes the ordering less sensitive to glare.
// Require distinct and populated groups: a lone color must not be split in two.
export function warmHue(rgb){
  const [r,g,b]=rgb
  if(r<48||r-g<.12*r||r-b<.32*r)return null
  return (g-b)/(r-Math.min(b,g))
}
const median=a=>a.sort((x,y)=>x-y)[a.length>>1]
export function warmPair(groups){
  const values=[]
  for(const g of groups){
    const a=[]
    for(const v of g){
      if(v.p[1]+v.p[4]<.65||v.w<.31||!v.rgb)continue
      const x=warmHue(v.rgb)
      if(x!=null)a.push(x)
    }
    if(a.length)values.push(median(a))
  }
  if(values.length<4)return
  values.sort((x,y)=>x-y)
  const lo=values[Math.floor(values.length/4)],hi=values[values.length-1-Math.floor(values.length/4)]
  const l=values.filter(v=>v<(lo+hi)/2),r=values.filter(v=>v>=(lo+hi)/2)
  if(Math.min(l.length,r.length)<(values.length>=10?3:2)||hi-lo<.14)return
  const a=median(l),b=median(r)
  // Two compact groups under this light. Never split a lone noisy hue
  // solely on brightness or on the number of frames in a burst.
  const spread=Math.max(median(l.map(v=>Math.abs(v-a))),median(r.map(v=>Math.abs(v-b))))
  if(a>.36||b<.18||b-a<Math.max(.16,3*spread))return
  return [a,b]
}
// Learned probabilities remain in use for low-saturation or unfamiliar samples.
export function calibrated(p,rgb,ref){
  if(!ref||!rgb||Math.max(...rgb)<42)return p
  const warm=p[1]+p[4],x=warmHue(rgb)
  if(ref.warm&&warm>.60&&x!=null){
    const [red,orange]=ref.warm
    const pr=1/(1+Math.exp(12*((x-red)/(orange-red)-.5)))
    const v=p.slice()
    v[1]=.94*warm*pr+.06*p[1];v[4]=warm-v[1]
    return v
  }
  if(!ref.every(Boolean))return p
  const f=feature(rgb)
  const d=ref.map(v=>Math.hypot(...v.map((x,j)=>x-f[j])))
  const c=strongest(d.map(x=>-x)),min=d[c],second=Math.min(...d.filter((_,i)=>i!==c))
  const w=.81*clip((second-min-.035)*5)*clip((.38-min)*5)
  if(!w)return p
  const q=d.map(v=>Math.exp(-26*(v*v-min*min)))
  const z=q.reduce((a,b)=>a+b,0)
  return p.map((v,i)=>v*(1-w)+q[i]*w/z)
}
export class Palette{
  samples=Array.from({length:6},()=>[])
  get refs(){return this.samples.map(a=>a.length>=3?[0,1,2,3].map(k=>a.map(x=>x[k]).sort((x,y)=>x-y)[a.length>>1]):null)}
  include(item,i){
    if(!item.rgb||Math.max(...item.rgb)<48||item.w<.35||item.p[i]<.63)return
    const a=this.samples[i]
    a.push(feature(item.rgb))
    if(a.length>44)a.shift()
  }
}
export function rectify(frame,palette){
  const ref=palette?.relative
  if(!ref)return frame.points.map(v=>({...v,p:calibrated(v.p,v.rgb,palette)}))
  const sides=[[],[],[],[],[],[]]
  for(const v of frame.points)sides[Math.floor(v.i/9)].push(v)
  const shifts=sides.map(cells=>exposure(cells,ref.levels))
  return frame.points.map(v=>{
    const p=calibrated(v.p,v.rgb,palette)
    return {...v,p:relativeVote(p,v,ref,shifts[Math.floor(v.i/9)])}
  })
}
export function scoredViews(frame,points,prior){
  const anchors=points.filter(p=>p.i%9===4&&p.w>.19)
  return frames.map(({ids,rows})=>{
    const r=mul(frame.r,rows)
    let hit=0,weight=0,good=0,bad=0
    for(const {i,w,p} of anchors){
      const val=p[Math.floor(ids[i]/9)]
      hit+=val*w;weight+=w
      if(val>.6&&w>=.25)good++
      if(val<.15&&w>=.4)bad++
    }
    const age=prior?frame.t-prior.t:Infinity
    const distance=age>=0&&age<.64?angle(prior.r,r):null
    const motion=distance==null?0:2.25*Math.max(0,1-distance/1.2)*clip((.64-age)/.4)
    return {r,ids,good,bad,hit,weight,distance,score:3.9*(hit-.55*weight)+motion}
  })
}
