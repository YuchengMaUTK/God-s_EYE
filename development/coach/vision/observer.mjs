// CNN, automatic framing and pose fit come from the production 3x3 pipeline.
// The only input to observe() is a captured image and its capture time in seconds.
import {Assets} from '../../src/core/assets.js'
import {Network} from '../../src/adapters/puzzles/333/network.js'
import {Engine} from '../../src/adapters/puzzles/333/vision/engine.js'
import {Tracker} from '../../src/adapters/puzzles/333/vision/track.js'
import {FACELETS,dot} from '../../src/adapters/puzzles/333/review/model-state.js'
import {readGrid,photograph,lightPoints} from './face-grid.mjs'
import {Lighting,LiveColours} from './lighting.mjs'
import {projectBounds} from './framing.mjs'

const clock=()=>performance.now()
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
const med=v=>v.sort((x,y)=>x-y)[v.length>>1]
function recenter(roi,m){
  const a=[],b=[],c=[]
  for(let k=0;k<m.length;k+=22)if(m[k]>.46){
    const x=m[k+1]+60*m[k+9],y=m[k+2]+60*m[k+10],s=27*Math.exp(m[k+11])
    if(s>10&&s<50&&x>12&&x<180&&y>12&&y<180){a.push(x);b.push(y);c.push(s)}
  }
  if(a.length<6)return null
  const dx=(med(a)-95.5)/192,dy=(med(b)-95.5)/192
  const size=clamp(roi.size*clamp(.72+.28*med(c)/25.5,.83,1.22),.09,1.59)
  return {x:clamp(roi.x+dx*roi.w,.03,.97),y:clamp(roi.y+dy*roi.h,.03,.97),size}
}
function extract(engine,row){
  const {a,w}=engine,m=row.matrix
  if(m.length<6*22)return null
  if(!engine.liveCam)engine.liveCam=a.alloc(14*4)
  const data=a.f32(engine.matrix,48*22)
  data.fill(0);data.set(m)
  a.u8(engine.tiles,144).fill(0)
  a.u8(engine.tiles,row.tiles.length).set(row.tiles)
  a.u8(engine.surface,row.surface.length).set(row.surface)
  if(w.fit_clip(engine.matrix,engine.tiles,engine.surface,1,18,.35,.33,0,engine.liveCam,engine.samples))return null
  const c=Array.from(a.f32(engine.liveCam,14))
  if(c[13]<3.25||c[11]<9||c[11]>59)return null
  const r=[c[0],c[3],c[6],-c[1],-c[4],-c[7],c[2],c[5],c[8]]
  const vec=v=>[0,1,2].map(i=>c[i]*v[0]+c[i+3]*v[1]+c[i+6]*v[2])
  const grid=a.f32(engine.samples,324)
  const matches=[]
  for(const {index:i,pos,n} of FACELETS){
    const normal=vec(n),incidence=normal[2]-1.495*c[12]
    if(incidence<.105)continue
    const [px,py,pz]=vec(pos.map((x,k)=>x+.495*n[k]))
    const q=c[11]/(1-c[12]*pz),x=c[9]+q*px,y=c[10]+q*py
    for(let k=0;k<m.length;k+=22){
      if(m[k]<.33)continue
      const dist=Math.hypot(m[k+1]-x,m[k+2]-y)/c[11]
      if(dist>.315)continue
      const vec=m.subarray(k+13,k+16)
      const similarity=dot(normal,vec)/Math.max(.3,Math.hypot(...vec))
      if(similarity<.72)continue
      const center=i%9===4
      if(center?m[k+21]<.30:m[k+21]>.81)continue
      const weight=m[k]*clamp(1.15-2.15*dist,0,1)*clamp(1.55*incidence+.30,.4,1)*
        clamp(similarity*1.15,.2,1)*(center&&m[k+21]<.6?.6:1)
      if(weight>.143)matches.push({i,k,x:m[k+1],y:m[k+2],dist,weight})
    }
  }
  const used=new Set(),seen=new Set(),points=[]
  matches.sort((x,y)=>y.weight-x.weight)
  for(const {i,k,x,y,dist,weight} of matches){
    if(used.has(k)||seen.has(i))continue
    used.add(k);seen.add(i)
    const g=grid.subarray(6*i,6*i+6)
    const total=g.reduce((a,b)=>a+b,0)
    const p=Array.from(m.subarray(k+3,k+9),(v,j)=>total>.12?.75*v+.25*g[j]/total:v)
    const rgb=Array.from(row.tiles.subarray(k/22*3,k/22*3+3))
    points.push({i,x,y,p,rgb,w:weight,d:dist})
  }
  if(points.length<5)return null
  return {r,points,fit:c[13],camera:c}
}
export class Observer {
  engine=new Engine()
  constructor(mode='C'){
    if(mode!=='A'){
      this.light=new Lighting(mode)
      this.history=new LiveColours()
    }
  }
  async start(entries){
    const a=new Assets(entries)
    this.net=new Network(a)
    await Promise.all([this.engine.start(a),this.net.start('wasm','A')])
    // Warm up the graph without reading or retaining a frame from the camera.
    await this.net.run('A',[new Uint8ClampedArray(192*192*4)])
    this.reset()
    return this.net.describe()
  }
  // Called on handoff to practice too. Keep the illumination of this room
  // until the worker closes, but never carry sticker history across resets.
  reset(handoff=false){
    this.anchor=null;this.tracker=null;this.dim='';this.misses=0;this.seek=0
    this.history?.clear()
    if(handoff)this.light?.resume()
  }
  async observe(image,t,type='read'){
    const time=clock(),dim=image.width+'x'+image.height
    if(this.dim!==dim){this.reset();this.dim=dim}
    const opts={locator:'focus'}
    if(!this.tracker)this.tracker=new Tracker(this.engine,18,opts)
    const tracker=this.tracker
    // A locked crop is re-centered by the predicted sticker scale/offset, never stretched.
    const scanning=type!=='read'
    const attempts=[null,[.5,.5,1.55],[.5,.5,.86],[.25,.5,.85],[.75,.5,.85],[.5,.25,.85],[.5,.75,.85]]
    const view=scanning&&!this.anchor&&attempts[this.seek%attempts.length]
    tracker.options.roi=this.anchor||(view?{x:view[0],y:view[1],size:view[2]}:null)
    tracker.add(image,t)
    const {roi,rgba}=tracker.take(1)[0],framed=clock()
    const pred=await this.net.run('A',[rgba])
    const row=this.engine.unpack(pred,rgba),inferred=clock()
    const {camera,...result}=extract(this.engine,row)||{}
    if(camera&&!scanning)result.box=projectBounds(camera,roi)
    if(this.light){
      this.light.begin(t,image)
      if(!camera||scanning)this.history.clear()
    }
    if(scanning&&camera){
      const face=readGrid(camera,row,rgba,roi,image,this.light)
      if(type==='photo'&&face&&!face.reason)face.photo=photograph(image,face.grid)
      result.face=face
    }
    if(camera&&this.light&&(!scanning||this.light.directional)){
      lightPoints(camera,rgba,roi,result.points,this.light,scanning?null:this.history,t,result.face?.plane)
    }
    const next=recenter(roi,row.matrix)
    if(camera&&next&&(!scanning||result.face?.seen>=5)){
      this.anchor=next;this.misses=0;this.seek=0
    }else if(scanning){
      this.anchor=null;this.seek++
    }else if(++this.misses>1){this.reset()}
    return {t,roi,...result,timing:[framed-time,inferred-framed,clock()-inferred]}
  }
}
